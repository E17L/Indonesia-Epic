import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { setEmailTransportForTests } from "@/server/email/resend-client";
import { toErrorResponse } from "@/server/http/api-response";
import { setDokuGatewayForTests } from "@/server/payments/doku-client";
import { computeDokuBodyDigest, signDokuPayload } from "@/server/payments/doku-signature";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import {
  cancelAdminBooking,
  formatScheduleManifestCsv,
  getAdminScheduleManifest,
  listAdminAuditLogs,
  listAdminBookings,
  reconcileScheduleCapacityDrift,
  recordAdminManualRefund,
} from "@/server/services/admin-operations-service";
import { getAdminOverviewStats } from "@/server/services/admin-overview-service";
import { reviewAdminPartnerAgency } from "@/server/services/admin-partner-service";
import { verifyAdminManualBankTransfer } from "@/server/services/admin-payment-service";
import { setAuthIdentityCreatorForTests } from "@/server/services/auth-service";
import { expirePendingBookings } from "@/server/services/booking-service";
import { initiateB2cCheckout } from "@/server/services/checkout-service";
import { processDokuWebhook } from "@/server/services/doku-webhook-service";
import {
  createPartnerHubBooking,
  registerPartnerAgency,
} from "@/server/services/partner-hub-service";
import {
  createTestDb,
  insertSchedule,
  tierByName,
  type TestDb,
} from "../support/db";

const DOKU_TEST_CLIENT_ID = "BRN-P8-TEST";
const DOKU_TEST_SECRET = "SK-phase8-test-secret-key-654321";

let t: TestDb;
let db: Db;
let opsAdmin: SessionUser;
let msgSeq = 0;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;

  const [adminRow] = await db
    .insert(schema.users)
    .values({
      email: "ops-p8@indonesiaepic.test",
      fullName: "Ops Finance Admin P8",
      role: "ops_admin",
      isActive: true,
    })
    .returning();

  opsAdmin = {
    id: adminRow!.id,
    email: adminRow!.email,
    fullName: adminRow!.fullName,
    role: "ops_admin",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
  };
});

beforeEach(() => {
  process.env.DOKU_CLIENT_ID = DOKU_TEST_CLIENT_ID;
  process.env.DOKU_SECRET_KEY = DOKU_TEST_SECRET;
  resetServerEnvCache();
  resetInMemoryRateLimits();

  setTurnstileVerifierForTests(async () => true);
  setAuthIdentityCreatorForTests(async () => ({
    authUserId: randomUUID(),
    emailConfirmedAt: new Date().toISOString(),
  }));
  setDokuGatewayForTests(async (input) => ({
    paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
    providerReference: `DOKU-${input.invoiceNumber}`,
  }));
  setEmailTransportForTests(async () => ({ providerMessageId: `re_p8_${++msgSeq}` }));
});

afterEach(() => {
  vi.restoreAllMocks();
  setTurnstileVerifierForTests(null);
  setAuthIdentityCreatorForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  delete process.env.DOKU_CLIENT_ID;
  delete process.env.DOKU_SECRET_KEY;
  resetServerEnvCache();
  resetInMemoryRateLimits();
});

afterAll(async () => t?.close());

async function sessionForUserEmail(email: string): Promise<SessionUser> {
  const [row] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email.toLowerCase()));
  if (!row) throw new Error(`User ${email} not found`);
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    partnerAgencyId: row.partnerAgencyId,
    isActive: row.isActive,
    emailVerifiedAt: row.emailVerifiedAt,
  };
}

function signDokuSuccess(invoiceNumber: string, amount: number, eventId: string) {
  const rawBody = JSON.stringify({
    event_id: eventId,
    order: { invoice_number: invoiceNumber, amount },
    transaction: { status: "SUCCESS", original_request_id: `DOKU-P8-${eventId}` },
  });
  const requestId = `req-${eventId}`;
  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const digest = computeDokuBodyDigest(rawBody);
  const signature = signDokuPayload({
    clientId: DOKU_TEST_CLIENT_ID,
    secretKey: DOKU_TEST_SECRET,
    requestId,
    requestTimestamp,
    requestTarget: "/api/webhooks/doku",
    rawBody,
  });
  return {
    rawBody,
    clientIdHeader: DOKU_TEST_CLIENT_ID,
    requestIdHeader: requestId,
    requestTimestampHeader: requestTimestamp,
    signatureHeader: signature,
    digestHeader: `SHA-256=${digest}`,
  };
}

describe("Phase 8 — Unified Operations & Finance Dashboard (Manifests, Cancellations, Refunds & Capacity Drift)", () => {
  it("Criterion 1: lists all confirmed/completed B2C and B2B participants on a combined schedule manifest with channel & agency labels, excludes unpaid holds, and exports valid RFC 4180 CSV", async () => {
    const goldTier = await tierByName(db, "Gold");
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 20,
      publicPriceAdult: 2_500_000,
      publicPriceChild: 1_800_000,
    });

    // 1. B2C Guest booking (1 adult + 1 child) -> settled via DOKU webhook
    const b2cSettled = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 1,
        locale: "en",
        contact: {
          name: "Ayu Direct",
          email: "ayu-p8@example.test",
          phone: "+6281211112222",
        },
        participants: [
          {
            fullName: "Ayu Direct",
            participantType: "adult",
            identityNumber: "3171000011112222",
            specialRequests: 'Halal meal, "no peanuts"',
          },
          {
            fullName: "Bima Direct",
            participantType: "child",
          },
        ],
      },
      { actor: null, clientIp: "198.51.100.81", publicOrigin: "http://localhost:3000" },
    );
    await processDokuWebhook(
      db,
      signDokuSuccess(b2cSettled.invoiceNumber, b2cSettled.totalAmount, `p8-evt-${randomUUID()}`),
    );

    // 2. B2B Partner booking (2 adults) -> settled via manual bank-transfer verification
    const reg = await registerPartnerAgency(
      db,
      {
        companyName: "Garuda Horizon Tours",
        contactEmail: "ops@garudahorizon.test",
        contactPhone: "+628118887700",
        adminFullName: "Hendra Putra",
        adminEmail: "hendra@garudahorizon.test",
        password: "StrongPassword123!",
      },
      { clientIp: "198.51.100.82" },
    );
    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "approved",
      tierId: goldTier.id,
      reason: "Approved Gold tier for Phase 8",
    });
    const partnerAdmin = await sessionForUserEmail("hendra@garudahorizon.test");

    const b2bSettled = await createPartnerHubBooking(
      db,
      partnerAdmin,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        paymentMethod: "bank_transfer_manual",
        agencyBookingRef: "GHT-9001",
        contact: {
          name: "Kenji Sato",
          email: "kenji-end@traveler.test",
          phone: "+819012345678",
        },
        participants: [
          { fullName: "Kenji Sato", participantType: "adult", identityNumber: "TK991122" },
          { fullName: "Yuki Sato", participantType: "adult", identityNumber: "TK991123" },
        ],
      },
      { partnerOrigin: "http://partner.localhost:3000" },
    );
    const [b2bPayment] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.bookingId, b2bSettled.bookingId));
    await verifyAdminManualBankTransfer(db, opsAdmin, b2bPayment!.id, {
      bankReference: "MANDIRI-GHT-9001",
    });

    // 3. Unpaid pending_payment B2C booking -> must NOT appear on confirmed manifest
    await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Unpaid Hold",
          email: "unpaid-p8@example.test",
          phone: "+6281299998888",
        },
        participants: [{ fullName: "Unpaid Traveler", participantType: "adult" }],
      },
      { actor: null, clientIp: "198.51.100.83", publicOrigin: "http://localhost:3000" },
    );

    const manifest = await getAdminScheduleManifest(db, opsAdmin, schedule.id);
    expect(manifest.summary.totalConfirmedPax).toBe(4);
    expect(manifest.summary.b2cPax).toBe(2);
    expect(manifest.summary.b2bPax).toBe(2);
    expect(manifest.summary.adultPax).toBe(3);
    expect(manifest.summary.childPax).toBe(1);

    const names = manifest.participants.map((p) => p.fullName);
    expect(names).toEqual(
      expect.arrayContaining(["Ayu Direct", "Bima Direct", "Kenji Sato", "Yuki Sato"]),
    );
    expect(names).not.toContain("Unpaid Traveler");

    const b2bEntry = manifest.participants.find((p) => p.fullName === "Kenji Sato")!;
    expect(b2bEntry.channelOriginLabel).toBe("B2B Partner");
    expect(b2bEntry.partnerAgencyName).toBe("Garuda Horizon Tours");

    const b2cEntry = manifest.participants.find((p) => p.fullName === "Ayu Direct")!;
    expect(b2cEntry.channelOriginLabel).toBe("B2C Guest");
    expect(b2cEntry.partnerAgencyName).toBeNull();

    // RFC 4180 CSV export validation
    const csv = formatScheduleManifestCsv(manifest);
    const csvLines = csv.trimEnd().split("\r\n");
    expect(csvLines).toHaveLength(5); // 1 header + 4 confirmed travelers
    expect(csvLines[0]).toContain("Booking Reference,Booking Status,Channel Origin,Partner Agency");
    expect(csv).toContain("Garuda Horizon Tours");
    expect(csv).toContain("Direct B2C");
    // Escaped comma & embedded double quotes per RFC 4180
    expect(csv).toContain('"Halal meal, ""no peanuts"""');

    // Also verify Admin Overview & Unified Booking filters
    const overview = await getAdminOverviewStats(db, opsAdmin);
    expect(overview.b2cMetrics.settledRevenueAmount).toBeGreaterThanOrEqual(b2cSettled.totalAmount);
    expect(overview.b2bMetrics.settledRevenueAmount).toBeGreaterThanOrEqual(
      b2bSettled.totalNetAmount,
    );

    const filteredB2b = await listAdminBookings(db, opsAdmin, {
      channel: "b2b_partner",
      agencyId: reg.agencyId,
    });
    expect(filteredB2b.bookings).toHaveLength(1);
    expect(filteredB2b.bookings[0]?.bookingReference).toBe(b2bSettled.bookingReference);
  });

  it("Criterion 2: records partial and full manual refunds, rejects overflow amounts with 422, and logs processed_by in refunds and audit_logs", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 10,
      publicPriceAdult: 2_500_000,
      publicPriceChild: 1_500_000,
    });

    // 2 adults = 5,000,000 IDR
    const checkout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Refund Test Buyer",
          email: "refund-buyer-p8@example.test",
          phone: "+6281233334444",
        },
        participants: [
          { fullName: "Traveler One", participantType: "adult" },
          { fullName: "Traveler Two", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.84", publicOrigin: "http://localhost:3000" },
    );

    const [paymentBefore] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.bookingId, checkout.bookingId));

    // Unsettled payment refund attempt -> 422 (PAYMENT_NOT_SETTLED)
    const unsettledStatus = await recordAdminManualRefund(db, opsAdmin, {
      paymentId: paymentBefore!.id,
      amount: 1_000_000,
      reason: "Attempt before settlement",
    }).then(
      () => 201,
      (e) => toErrorResponse(e).status,
    );
    expect(unsettledStatus).toBe(422);

    // Settle payment via verified DOKU webhook (5,000,000 IDR)
    await processDokuWebhook(
      db,
      signDokuSuccess(checkout.invoiceNumber, checkout.totalAmount, `p8-rf-${randomUUID()}`),
    );

    // 1. Single refund exceeding 5,000,000 -> 422 (REFUND_EXCEEDS_PAYMENT)
    const overflowSingleStatus = await recordAdminManualRefund(db, opsAdmin, {
      paymentId: paymentBefore!.id,
      amount: 5_000_001,
      reason: "Exceeds settled value",
    }).then(
      () => 201,
      (e) => toErrorResponse(e).status,
    );
    expect(overflowSingleStatus).toBe(422);

    // 2. Valid partial refund of 2,000,000
    const partial = await recordAdminManualRefund(db, opsAdmin, {
      paymentId: paymentBefore!.id,
      amount: 2_000_000,
      reason: "Partial goodwill refund — wire #RF1",
    });
    expect(partial.amount).toBe(2_000_000);
    expect(partial.remainingRefundableAmount).toBe(3_000_000);
    expect(partial.paymentStatus).toBe("paid");
    expect(partial.processedBy).toBe(opsAdmin.id);

    // 3. Second partial refund exceeding remaining 3,000,000 -> 422
    const overflowCumulativeStatus = await recordAdminManualRefund(db, opsAdmin, {
      paymentId: paymentBefore!.id,
      amount: 3_000_500,
      reason: "Exceeds remaining balance",
    }).then(
      () => 201,
      (e) => toErrorResponse(e).status,
    );
    expect(overflowCumulativeStatus).toBe(422);

    // 4. Final refund of exact remaining 3,000,000 -> transitions payment to `refunded`
    const finalRefund = await recordAdminManualRefund(db, opsAdmin, {
      paymentId: paymentBefore!.id,
      amount: 3_000_000,
      reason: "Remaining balance refund — wire #RF2",
    });
    expect(finalRefund.cumulativeRefundedAmount).toBe(5_000_000);
    expect(finalRefund.remainingRefundableAmount).toBe(0);
    expect(finalRefund.paymentStatus).toBe("refunded");

    // Verify refunds rows & audit_logs store processed_by = opsAdmin.id
    const savedRefunds = await db
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.paymentId, paymentBefore!.id));
    expect(savedRefunds).toHaveLength(2);
    expect(savedRefunds.every((r) => r.processedBy === opsAdmin.id && r.status === "processed")).toBe(
      true,
    );

    const refundAudits = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.entityType, "refund"),
          eq(schema.auditLogs.action, "refund.recorded"),
        ),
      );
    expect(refundAudits.length).toBeGreaterThanOrEqual(2);
    expect(refundAudits.every((a) => a.actorUserId === opsAdmin.id)).toBe(true);
  });

  it("Criterion 3: cancels an active booking and releases capacity once, and returns 409 when cancelling an already cancelled or expired booking", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      capacity: 10,
      publicPriceAdult: 8_500_000,
      publicPriceChild: 6_400_000,
    });

    // Booking 1 (3 seats) -> cancel once, then attempt second cancel -> 409
    const b1 = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 3,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Cancel Test One",
          email: "cancel-one-p8@example.test",
          phone: "+6281255556666",
        },
        participants: [
          { fullName: "Pax 1", participantType: "adult" },
          { fullName: "Pax 2", participantType: "adult" },
          { fullName: "Pax 3", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.85", publicOrigin: "http://localhost:3000" },
    );

    // Booking 2 (2 seats) -> expire via pg_cron worker, then attempt admin cancel -> 409
    const b2 = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Expire Test Two",
          email: "expire-two-p8@example.test",
          phone: "+6281277778888",
        },
        participants: [
          { fullName: "Pax A", participantType: "adult" },
          { fullName: "Pax B", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.86", publicOrigin: "http://localhost:3000" },
    );

    const [midSchedule] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(midSchedule?.reservedSlots).toBe(5);

    const cancelled = await cancelAdminBooking(db, opsAdmin, b1.bookingId, {
      reason: "Customer requested manual cancellation",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.releasedSlots).toBe(3);

    const [afterFirstCancel] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(afterFirstCancel?.reservedSlots).toBe(2);

    // Repeat cancel on already-cancelled booking -> 409 and 0 extra seats released
    const repeatCancelStatus = await cancelAdminBooking(db, opsAdmin, b1.bookingId, {
      reason: "Duplicate cancellation attempt",
    }).then(
      () => 200,
      (e) => toErrorResponse(e).status,
    );
    expect(repeatCancelStatus).toBe(409);

    // Force b2 hold past expiry and run expirePendingBookings()
    await db
      .update(schema.bookings)
      .set({ expiresAt: sql`now() - interval '5 minutes'` })
      .where(eq(schema.bookings.id, b2.bookingId));
    await expirePendingBookings(db);

    const [afterExpiry] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(afterExpiry?.reservedSlots).toBe(0);

    // Attempt admin cancel on already-expired booking -> 409 and reserved_slots stays 0
    const expiredCancelStatus = await cancelAdminBooking(db, opsAdmin, b2.bookingId, {
      reason: "Cancel after expiry attempt",
    }).then(
      () => 200,
      (e) => toErrorResponse(e).status,
    );
    expect(expiredCancelStatus).toBe(409);

    const [finalSchedule] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(finalSchedule?.reservedSlots).toBe(0);
  });

  it("Criterion 4: detects injected drift in v_schedule_capacity_drift, emits structured error alerts, and exposes entries in the audit-log viewer", async () => {
    const cleanReport = await reconcileScheduleCapacityDrift(db, opsAdmin.id);
    expect(cleanReport.healthy).toBe(true);
    expect(cleanReport.driftCount).toBe(0);

    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 15,
      publicPriceAdult: 2_500_000,
      publicPriceChild: 1_800_000,
    });

    // Inject artificial reserved_slots drift (+4 phantom seats with 0 holding bookings)
    await db
      .update(schema.tourSchedules)
      .set({ reservedSlots: 4 })
      .where(eq(schema.tourSchedules.id, schedule.id));

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const driftReport = await reconcileScheduleCapacityDrift(db, opsAdmin.id);
      expect(driftReport.healthy).toBe(false);
      expect(driftReport.driftCount).toBe(1);
      expect(driftReport.drifts[0]).toEqual({
        scheduleId: schedule.id,
        reservedSlots: 4,
        expectedReservedSlots: 0,
      });

      // Verify structured JSON error alert emitted
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const parsedLog = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as {
        level: string;
        event: string;
        driftCount: number;
      };
      expect(parsedLog.level).toBe("error");
      expect(parsedLog.event).toBe("capacity.drift_detected");
      expect(parsedLog.driftCount).toBe(1);

      // Verify Admin Audit-Log Viewer returns the recorded drift event
      const auditLogs = await listAdminAuditLogs(db, opsAdmin, {
        entityType: "tour_schedule",
        actionSearch: "capacity.drift_detected",
      });
      expect(auditLogs.length).toBeGreaterThanOrEqual(1);
      expect(auditLogs[0]?.entityId).toBe(schedule.id);
    } finally {
      // Restore schedule to 0 drift so database remains clean
      await db
        .update(schema.tourSchedules)
        .set({ reservedSlots: 0 })
        .where(eq(schema.tourSchedules.id, schedule.id));
    }
  });
});
