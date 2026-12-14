import { createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { DomainError, isDomainError } from "@/server/domain/errors";
import {
  setEmailTransportForTests,
  type OutboundEmailMessage,
} from "@/server/email/resend-client";
import { setDokuGatewayForTests } from "@/server/payments/doku-client";
import { computeDokuBodyDigest, signDokuPayload } from "@/server/payments/doku-signature";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import { createBooking, expirePendingBookings } from "@/server/services/booking-service";
import {
  initiateB2cCheckout,
  retryB2cBookingPayment,
} from "@/server/services/checkout-service";
import { processDokuWebhook } from "@/server/services/doku-webhook-service";
import { processResendDeliveryWebhook } from "@/server/services/email-outbox-service";
import {
  bookingRequest,
  createTestDb,
  insertAgencyWithAgent,
  insertSchedule,
  testPolicy,
  type TestDb,
} from "../support/db";

const DOKU_CLIENT_ID = "BRN-0246-EPIC";
const DOKU_SECRET = "SK-indonesia-epic-doku-secret-2026";
const RESEND_RAW_KEY = Buffer.from("resend-webhook-test-secret-key-2026").toString("base64");
const RESEND_WEBHOOK_SECRET = `whsec_${RESEND_RAW_KEY}`;

let t: TestDb;
let db: Db;
let sentEmails: Array<OutboundEmailMessage & { providerMessageId: string }> = [];
let emailCounter = 0;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});

beforeEach(() => {
  sentEmails = [];
  process.env.DOKU_CLIENT_ID = DOKU_CLIENT_ID;
  process.env.DOKU_SECRET_KEY = DOKU_SECRET;
  process.env.RESEND_WEBHOOK_SECRET = RESEND_WEBHOOK_SECRET;
  process.env.MAX_PENDING_BOOKINGS_PER_EMAIL = "3";
  process.env.CHECKOUT_RATE_LIMIT_PER_MINUTE = "20";
  resetServerEnvCache();
  resetInMemoryRateLimits();

  setTurnstileVerifierForTests(async () => true);
  setDokuGatewayForTests(async (input) => ({
    paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
    providerReference: `DOKU-REF-${input.invoiceNumber}`,
  }));
  setEmailTransportForTests(async (msg) => {
    const providerMessageId = `re_msg_${++emailCounter}`;
    sentEmails.push({ ...msg, providerMessageId });
    return { providerMessageId };
  });
});

afterEach(() => {
  setTurnstileVerifierForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  delete process.env.DOKU_CLIENT_ID;
  delete process.env.DOKU_SECRET_KEY;
  delete process.env.RESEND_WEBHOOK_SECRET;
  resetServerEnvCache();
  resetInMemoryRateLimits();
  vi.restoreAllMocks();
});

afterAll(async () => t?.close());

async function expectDomainErr(
  promise: Promise<unknown>,
  code: Parameters<typeof isDomainError>[1],
) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isDomainError(err, code), `expected DomainError ${code}, got ${String(err)}`).toBe(true);
}

function buildSignedDokuWebhook(input: {
  requestId: string;
  invoiceNumber: string;
  amount: number;
  status: "SUCCESS" | "FAILED" | "EXPIRED";
  locale?: "en" | "id";
}) {
  const rawBody = JSON.stringify({
    locale: input.locale ?? "en",
    order: { invoice_number: input.invoiceNumber, amount: input.amount },
    transaction: { status: input.status, original_request_id: `orig-${input.requestId}` },
  });
  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const signature = signDokuPayload({
    clientId: DOKU_CLIENT_ID,
    secretKey: DOKU_SECRET,
    requestId: input.requestId,
    requestTimestamp,
    requestTarget: "/api/webhooks/doku",
    rawBody,
  });
  return {
    rawBody,
    clientIdHeader: DOKU_CLIENT_ID,
    requestIdHeader: input.requestId,
    requestTimestampHeader: requestTimestamp,
    signatureHeader: signature,
    digestHeader: `SHA-256=${computeDokuBodyDigest(rawBody)}`,
  };
}

describe("B2C Checkout, Pre-DOKU Payment Persistence & Abuse Guards (FR-05, ADR-06, ADR-10)", () => {
  it("persists payments(pending) BEFORE calling DOKU and ignores/rejects client-supplied prices", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 10,
      publicPriceAdult: 2_500_000,
      publicPriceChild: 1_800_000,
    });

    // Reject client-supplied price smuggling (BR-3)
    await expect(
      initiateB2cCheckout(
        db,
        {
          scheduleId: schedule.id,
          adultCount: 1,
          childCount: 0,
          contact: { name: "Attacker", email: "att@example.test", phone: "+628123456" },
          participants: [{ fullName: "Attacker", participantType: "adult" }],
          totalAmount: 1000,
        },
        { actor: null, clientIp: "198.51.100.1", publicOrigin: "https://indonesiaepic.test" },
      ),
    ).rejects.toThrow();

    let sawPendingPaymentInsideDokuCall = false;
    setDokuGatewayForTests(async (input) => {
      const rowsInDb = await db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.idempotencyKey, input.idempotencyKey));
      sawPendingPaymentInsideDokuCall = rowsInDb.length === 1 && rowsInDb[0]?.status === "pending";
      return {
        paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
        providerReference: `TOK-${input.invoiceNumber}`,
      };
    });

    const checkout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 1,
        contact: { name: "Sari Dewi", email: "sari@example.test", phone: "+62 812-9999-0000" },
        participants: [
          { fullName: "Sari Dewi", participantType: "adult" },
          { fullName: "Adi Saputra", participantType: "adult" },
          { fullName: "Kiki Saputra", participantType: "child" },
        ],
        locale: "id",
        turnstileToken: "ok-token",
      },
      { actor: null, clientIp: "198.51.100.2", publicOrigin: "https://indonesiaepic.test" },
    );

    expect(sawPendingPaymentInsideDokuCall).toBe(true);
    expect(checkout.totalAmount).toBe(2 * 2_500_000 + 1_800_000);
    expect(checkout.paymentUrl).toContain(checkout.invoiceNumber);
  });

  it("blocks failed Turnstile tokens and per-email pending booking hoarding (R3)", async () => {
    const schedule = await insertSchedule(db, { capacity: 12 });

    setTurnstileVerifierForTests(async () => false);
    await expectDomainErr(
      initiateB2cCheckout(
        db,
        {
          scheduleId: schedule.id,
          adultCount: 1,
          childCount: 0,
          contact: { name: "Bot", email: "bot@example.test", phone: "+628111111" },
          participants: [{ fullName: "Bot", participantType: "adult" }],
        },
        { actor: null, clientIp: "198.51.100.3", publicOrigin: "https://indonesiaepic.test" },
      ),
      "CAPTCHA_FAILED",
    );

    // Enable Turnstile and verify per-email pending cap (MAX_PENDING_BOOKINGS_PER_EMAIL = 2)
    setTurnstileVerifierForTests(async () => true);
    process.env.MAX_PENDING_BOOKINGS_PER_EMAIL = "2";
    resetServerEnvCache();

    const makePayload = () => ({
      scheduleId: schedule.id,
      adultCount: 1,
      childCount: 0,
      contact: { name: "Hoarder", email: "hoarder@example.test", phone: "+628111112" },
      participants: [{ fullName: "Hoarder", participantType: "adult" as const }],
    });

    await initiateB2cCheckout(db, makePayload(), {
      actor: null,
      clientIp: "198.51.100.4",
      publicOrigin: "https://indonesiaepic.test",
    });
    await initiateB2cCheckout(db, makePayload(), {
      actor: null,
      clientIp: "198.51.100.4",
      publicOrigin: "https://indonesiaepic.test",
    });

    await expectDomainErr(
      initiateB2cCheckout(db, makePayload(), {
        actor: null,
        clientIp: "198.51.100.4",
        publicOrigin: "https://indonesiaepic.test",
      }),
      "TOO_MANY_PENDING_BOOKINGS",
    );
  });

  it("releases held seats immediately if DOKU invoice creation fails, and supports payment retry (R4)", async () => {
    const schedule = await insertSchedule(db, { capacity: 5 });

    setDokuGatewayForTests(async () => {
      throw new DomainError("PAYMENT_GATEWAY_ERROR", "DOKU 502");
    });

    await expectDomainErr(
      initiateB2cCheckout(
        db,
        {
          scheduleId: schedule.id,
          adultCount: 3,
          childCount: 0,
          contact: { name: "Rina", email: "rina@example.test", phone: "+628123123" },
          participants: [
            { fullName: "Rina", participantType: "adult" },
            { fullName: "Tono", participantType: "adult" },
            { fullName: "Dina", participantType: "adult" },
          ],
        },
        { actor: null, clientIp: "198.51.100.5", publicOrigin: "https://indonesiaepic.test" },
      ),
      "PAYMENT_GATEWAY_ERROR",
    );

    const [afterFail] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(afterFail!.reservedSlots).toBe(0);

    // Restore DOKU and test idempotent retry + wrong-email rejection
    setDokuGatewayForTests(async (input) => ({
      paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
      providerReference: `REF-${input.invoiceNumber}`,
    }));

    const okCheckout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        contact: { name: "Rina", email: "rina2@example.test", phone: "+628123123" },
        participants: [{ fullName: "Rina", participantType: "adult" }],
      },
      { actor: null, clientIp: "198.51.100.6", publicOrigin: "https://indonesiaepic.test" },
    );

    await expectDomainErr(
      retryB2cBookingPayment(
        db,
        okCheckout.bookingId,
        { contactEmail: "stranger@example.test" },
        { actor: null, publicOrigin: "https://indonesiaepic.test" },
      ),
      "FORBIDDEN",
    );

    const retried = await retryB2cBookingPayment(
      db,
      okCheckout.bookingId,
      { contactEmail: "rina2@example.test" },
      { actor: null, publicOrigin: "https://indonesiaepic.test" },
    );
    expect(retried.paymentUrl).toBe(okCheckout.paymentUrl);
    expect(retried.invoiceNumber).toBe(okCheckout.invoiceNumber);
  });
});

describe("DOKU Webhooks, Idempotency, Outbox `confirmed -> completed` & Resend Delivery Audit", () => {
  it("rejects forged webhooks, deduplicates replays, sends confirmation email, and updates Resend delivery status", async () => {
    const schedule = await insertSchedule(db, { capacity: 8, publicPriceAdult: 3_000_000 });
    const checkout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        contact: { name: "Dimas", email: "dimas@example.test", phone: "+6281999888" },
        participants: [
          { fullName: "Dimas", participantType: "adult" },
          { fullName: "Laras", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.10", publicOrigin: "https://indonesiaepic.test" },
    );

    // 1. Forged signature -> 401 and zero state change
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const forgedOutcome = await processDokuWebhook(db, {
      ...buildSignedDokuWebhook({
        requestId: "evt-forged-1",
        invoiceNumber: checkout.invoiceNumber,
        amount: checkout.totalAmount,
        status: "SUCCESS",
      }),
      signatureHeader: "HMACSHA256=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    });
    warnSpy.mockRestore();
    expect(forgedOutcome).toMatchObject({ ok: false, status: 401 });

    const [stillPending] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, checkout.bookingId));
    expect(stillPending!.status).toBe("pending_payment");

    // 2. Valid signed webhook -> paid -> confirmed -> outbox sends email -> completed (DECISIONS.md A6)
    const signedWebhook = buildSignedDokuWebhook({
      requestId: "evt-doku-unique-100",
      invoiceNumber: checkout.invoiceNumber,
      amount: checkout.totalAmount,
      status: "SUCCESS",
    });

    const firstOutcome = await processDokuWebhook(db, signedWebhook);
    expect(firstOutcome).toEqual({
      ok: true,
      status: 200,
      body: { received: true, duplicate: false, resolution: "confirmed" },
    });

    const [completedBooking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, checkout.bookingId));
    expect(completedBooking!.status).toBe("completed");

    const history = await db
      .select()
      .from(schema.bookingStatusHistory)
      .where(eq(schema.bookingStatusHistory.bookingId, checkout.bookingId));
    expect(history.map((h) => h.newStatus)).toEqual([
      "pending_payment",
      "confirmed",
      "completed",
    ]);

    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.to).toBe("dimas@example.test");

    // 3. Duplicate replay with same event_id -> 200 duplicate:true and zero extra emails
    const replayOutcome = await processDokuWebhook(db, signedWebhook);
    expect(replayOutcome).toEqual({
      ok: true,
      status: 200,
      body: { received: true, duplicate: true, resolution: "noop" },
    });
    expect(sentEmails).toHaveLength(1);

    // 4. Resend delivery webhook updates notification_logs.status -> 'delivered'
    const resendBody = JSON.stringify({
      type: "email.delivered",
      data: { email_id: sentEmails[0]!.providerMessageId },
    });
    const tsSec = Math.floor(Date.now() / 1000);
    const svixId = "msg_resend_100";
    const svixMac = createHmac("sha256", Buffer.from(RESEND_RAW_KEY, "base64"))
      .update(`${svixId}.${tsSec}.${resendBody}`, "utf8")
      .digest("base64");

    const resendOutcome = await processResendDeliveryWebhook(db, {
      rawBody: resendBody,
      svixId,
      svixTimestamp: String(tsSec),
      svixSignature: `v1,${svixMac}`,
    });
    expect(resendOutcome).toEqual({ ok: true, status: 200, updated: true });

    const [notif] = await db
      .select()
      .from(schema.notificationLogs)
      .where(eq(schema.notificationLogs.bookingId, checkout.bookingId));
    expect(notif?.status).toBe("delivered");
  });

  it("handles late payment after pg_cron expiry: re-reserves when seats exist, queues refund when full (ADR-06 / R1)", async () => {
    // Path A: Seats still available after expiry -> re-reserves & completes
    const scheduleOpen = await insertSchedule(db, { capacity: 4, publicPriceAdult: 2_000_000 });
    const checkoutA = await initiateB2cCheckout(
      db,
      {
        scheduleId: scheduleOpen.id,
        adultCount: 2,
        childCount: 0,
        contact: { name: "Late A", email: "late-a@example.test", phone: "+628100001" },
        participants: [
          { fullName: "Late A1", participantType: "adult" },
          { fullName: "Late A2", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.20", publicOrigin: "https://indonesiaepic.test" },
    );

    await db
      .update(schema.bookings)
      .set({ expiresAt: sql`now() - interval '2 minutes'` })
      .where(eq(schema.bookings.id, checkoutA.bookingId));
    await expirePendingBookings(db);

    const lateReReserve = await processDokuWebhook(
      db,
      buildSignedDokuWebhook({
        requestId: "evt-late-rereserve-1",
        invoiceNumber: checkoutA.invoiceNumber,
        amount: checkoutA.totalAmount,
        status: "SUCCESS",
      }),
    );
    expect(lateReReserve).toMatchObject({
      ok: true,
      body: { resolution: "re_reserved" },
    });

    const [schedAAfter] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, scheduleOpen.id));
    expect(schedAAfter!.reservedSlots).toBe(2);

    const [bookingAAfter] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, checkoutA.bookingId));
    expect(bookingAAfter!.status).toBe("completed");

    // Path B: Schedule sold out after expiry -> never overbooks; queues pending refund
    const scheduleTight = await insertSchedule(db, { capacity: 2, publicPriceAdult: 2_000_000 });
    const checkoutB = await initiateB2cCheckout(
      db,
      {
        scheduleId: scheduleTight.id,
        adultCount: 2,
        childCount: 0,
        contact: { name: "Late B", email: "late-b@example.test", phone: "+628100002" },
        participants: [
          { fullName: "Late B1", participantType: "adult" },
          { fullName: "Late B2", participantType: "adult" },
        ],
      },
      { actor: null, clientIp: "198.51.100.21", publicOrigin: "https://indonesiaepic.test" },
    );

    await db
      .update(schema.bookings)
      .set({ expiresAt: sql`now() - interval '2 minutes'` })
      .where(eq(schema.bookings.id, checkoutB.bookingId));
    await expirePendingBookings(db);

    // Another traveler books the 2 released seats
    await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(scheduleTight.id, 2, 0),
        packageTitle: "Bromo",
      },
      testPolicy,
    );

    const lateRefund = await processDokuWebhook(
      db,
      buildSignedDokuWebhook({
        requestId: "evt-late-refund-2",
        invoiceNumber: checkoutB.invoiceNumber,
        amount: checkoutB.totalAmount,
        status: "SUCCESS",
      }),
    );
    expect(lateRefund).toMatchObject({
      ok: true,
      body: { resolution: "refund_queued" },
    });

    const [schedBAfter] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, scheduleTight.id));
    expect(schedBAfter!.reservedSlots).toBe(2); // Zero overbooking!

    const [bookingBAfter] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, checkoutB.bookingId));
    expect(bookingBAfter!.status).toBe("expired");

    const queuedRefunds = await db.select().from(schema.refunds);
    expect(queuedRefunds.some((r) => r.amount === checkoutB.totalAmount && r.status === "pending")).toBe(
      true,
    );
  });

  it("routes B2B confirmation emails strictly to the partner agent, never to the end traveler (B-09)", async () => {
    const schedule = await insertSchedule(db, { capacity: 6, publicPriceAdult: 2_000_000 });
    const { agency, agent } = await insertAgencyWithAgent(db, { tierName: "Gold" });

    const b2bBooking = await createBooking(
      db,
      {
        actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
        request: bookingRequest(schedule.id, 1, 0, {
          contact: {
            name: "End Traveler Client",
            email: "end-client-never-email@example.test",
            phone: "+628177777",
          },
        }),
        packageTitle: "Komodo",
      },
      testPolicy,
    );

    const b2bInvoiceNo = `PAY-${b2bBooking.bookingReference}-1`;
    await db.insert(schema.payments).values({
      bookingId: b2bBooking.id,
      paymentType: "full",
      paymentMethod: "doku",
      provider: "DOKU",
      idempotencyKey: `doku-${b2bBooking.id}-1`,
      invoiceNumber: b2bInvoiceNo,
      amount: b2bBooking.totalAmount,
      status: "pending",
    });

    sentEmails = [];
    await processDokuWebhook(
      db,
      buildSignedDokuWebhook({
        requestId: "evt-b2b-email-check-1",
        invoiceNumber: b2bInvoiceNo,
        amount: b2bBooking.totalAmount,
        status: "SUCCESS",
      }),
    );

    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.to).toBe(agent.email);
    expect(sentEmails[0]?.to).not.toBe("end-client-never-email@example.test");
  });
});
