import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import {
  setEmailTransportForTests,
  type OutboundEmailMessage,
} from "@/server/email/resend-client";
import { setDokuGatewayForTests } from "@/server/payments/doku-client";
import { computeDokuBodyDigest, signDokuPayload } from "@/server/payments/doku-signature";
import { hashMagicLinkToken } from "@/server/security/magic-link";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import { createBooking } from "@/server/services/booking-service";
import { initiateB2cCheckout } from "@/server/services/checkout-service";
import {
  getCustomerDashboardData,
  linkVerifiedGuestBookings,
  listCustomerBookings,
} from "@/server/services/customer-account-service";
import { processDokuWebhook } from "@/server/services/doku-webhook-service";
import {
  GENERIC_LOOKUP_MESSAGE,
  getBookingDetailByMagicToken,
  requestGuestBookingMagicLink,
  updateB2cBookingParticipants,
} from "@/server/services/guest-booking-service";
import {
  bookingRequest,
  createTestDb,
  insertAgencyWithAgent,
  insertSchedule,
  testPolicy,
  type TestDb,
} from "../support/db";

const DOKU_CLIENT_ID = "BRN-0246-P5";
const DOKU_SECRET = "SK-indonesia-epic-phase5-secret-2026";

let t: TestDb;
let db: Db;
let sentEmails: OutboundEmailMessage[] = [];
let msgSeq = 0;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});

beforeEach(() => {
  sentEmails = [];
  process.env.DOKU_CLIENT_ID = DOKU_CLIENT_ID;
  process.env.DOKU_SECRET_KEY = DOKU_SECRET;
  process.env.LOOKUP_RATE_LIMIT_PER_MINUTE = "4";
  resetServerEnvCache();
  resetInMemoryRateLimits();

  setTurnstileVerifierForTests(async () => true);
  setDokuGatewayForTests(async (input) => ({
    paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
    providerReference: `REF-${input.invoiceNumber}`,
  }));
  setEmailTransportForTests(async (msg) => {
    sentEmails.push(msg);
    return { providerMessageId: `re_p5_${++msgSeq}` };
  });
});

afterEach(() => {
  setTurnstileVerifierForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  delete process.env.DOKU_CLIENT_ID;
  delete process.env.DOKU_SECRET_KEY;
  delete process.env.LOOKUP_RATE_LIMIT_PER_MINUTE;
  resetServerEnvCache();
  resetInMemoryRateLimits();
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

function extractMagicTokenFromEmail(text: string): string {
  const match = text.match(/\/bookings\/access\/([A-Za-z0-9_-]+)/);
  if (!match?.[1]) {
    throw new Error(`No magic link found in email text: ${text}`);
  }
  return match[1];
}

describe("Guest Magic Links — Zero Raw Token Storage & Expiration (Phase 5 Acceptance Criterion 1)", () => {
  it("stores only SHA-256 token_hash across all DB tables, supports reusable access until expiry, and rejects expired/unknown tokens identically", async () => {
    const schedule = await insertSchedule(db, {
      departureDate: "2027-07-15",
      returnDate: "2027-07-18",
      capacity: 10,
      publicPriceAdult: 3_200_000,
    });

    const checkout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        contact: { name: "Maya Putri", email: "maya@example.test", phone: "+62812345000" },
        participants: [{ fullName: "Maya Putri", participantType: "adult" }],
      },
      { actor: null, clientIp: "198.51.100.50", publicOrigin: "https://indonesiaepic.test" },
    );

    const rawBody = JSON.stringify({
      order: { invoice_number: checkout.invoiceNumber, amount: checkout.totalAmount },
      transaction: { status: "SUCCESS" },
    });
    const ts = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    await processDokuWebhook(db, {
      rawBody,
      clientIdHeader: DOKU_CLIENT_ID,
      requestIdHeader: "evt-p5-confirm-1",
      requestTimestampHeader: ts,
      signatureHeader: signDokuPayload({
        clientId: DOKU_CLIENT_ID,
        secretKey: DOKU_SECRET,
        requestId: "evt-p5-confirm-1",
        requestTimestamp: ts,
        requestTarget: "/api/webhooks/doku",
        rawBody,
      }),
      digestHeader: `SHA-256=${computeDokuBodyDigest(rawBody)}`,
    });

    expect(sentEmails).toHaveLength(1);
    const rawToken = extractMagicTokenFromEmail(sentEmails[0]!.text);

    // Verify rawToken does NOT appear in booking_access_tokens, email_outbox, notification_logs, or audit_logs!
    const [tokensTable, outboxTable, notifTable, auditTable] = await Promise.all([
      db.select().from(schema.bookingAccessTokens),
      db.select().from(schema.emailOutbox),
      db.select().from(schema.notificationLogs),
      db.select().from(schema.auditLogs),
    ]);
    const dbDump = JSON.stringify({ tokensTable, outboxTable, notifTable, auditTable });
    expect(dbDump).not.toContain(rawToken);
    expect(tokensTable.some((r) => r.tokenHash === hashMagicLinkToken(rawToken))).toBe(true);

    // Reusable access before expiry updates used_at
    const firstAccess = await getBookingDetailByMagicToken(db, rawToken);
    const secondAccess = await getBookingDetailByMagicToken(db, rawToken);
    expect(firstAccess.bookingReference).toBe(checkout.bookingReference);
    expect(secondAccess.status).toBe("completed");

    const [tokenRow] = await db
      .select()
      .from(schema.bookingAccessTokens)
      .where(eq(schema.bookingAccessTokens.tokenHash, hashMagicLinkToken(rawToken)));
    expect(tokenRow?.usedAt).not.toBeNull();

    // Unknown & malformed tokens -> generic INVALID_OR_EXPIRED_MAGIC_LINK
    await expectDomainErr(getBookingDetailByMagicToken(db, "short"), "INVALID_OR_EXPIRED_MAGIC_LINK");
    await expectDomainErr(
      getBookingDetailByMagicToken(db, "A".repeat(43)),
      "INVALID_OR_EXPIRED_MAGIC_LINK",
    );

    // Expire the token -> identical generic INVALID_OR_EXPIRED_MAGIC_LINK
    await db
      .update(schema.bookingAccessTokens)
      .set({ expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.bookingAccessTokens.id, tokenRow!.id));

    await expectDomainErr(
      getBookingDetailByMagicToken(db, rawToken),
      "INVALID_OR_EXPIRED_MAGIC_LINK",
    );
  });
});

describe("Non-Enumerating Manual Lookup with Rate Limit & CAPTCHA (Phase 5 Acceptance Criterion 2)", () => {
  it("returns identical messages for matching, mismatched, unknown, and B2B bookings while enforcing CAPTCHA & rate limits", async () => {
    const schedule = await insertSchedule(db, { capacity: 10 });
    const guestBooking = await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(schedule.id, 1, 0, {
          contact: { name: "Nadia", email: "nadia@example.test", phone: "+628120001" },
        }),
        packageTitle: "Bromo",
      },
      testPolicy,
    );

    const { agency, agent } = await insertAgencyWithAgent(db);
    const b2bBooking = await createBooking(
      db,
      {
        actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
        request: bookingRequest(schedule.id, 1, 0, {
          contact: { name: "B2B Client", email: "b2b-client@example.test", phone: "+628120002" },
        }),
        packageTitle: "Bromo",
      },
      testPolicy,
    );

    sentEmails = [];

    // 1. Valid B2C match -> emails link & returns GENERIC_LOOKUP_MESSAGE
    const hit = await requestGuestBookingMagicLink(
      db,
      {
        bookingReference: guestBooking.bookingReference,
        email: "nadia@example.test",
        locale: "en",
      },
      { clientIp: "198.51.100.60", publicOrigin: "https://indonesiaepic.test" },
    );
    expect(hit).toEqual({ accepted: true, message: GENERIC_LOOKUP_MESSAGE });
    expect(sentEmails).toHaveLength(1);

    // 2. Wrong email on valid reference -> exact same response, 0 emails
    const missWrongEmail = await requestGuestBookingMagicLink(
      db,
      {
        bookingReference: guestBooking.bookingReference,
        email: "other@example.test",
        locale: "en",
      },
      { clientIp: "198.51.100.61", publicOrigin: "https://indonesiaepic.test" },
    );
    expect(missWrongEmail).toEqual(hit);
    expect(sentEmails).toHaveLength(1);

    // 3. B2B booking reference + end-traveler email -> exact same response, 0 emails
    const missB2b = await requestGuestBookingMagicLink(
      db,
      {
        bookingReference: b2bBooking.bookingReference,
        email: "b2b-client@example.test",
        locale: "en",
      },
      { clientIp: "198.51.100.62", publicOrigin: "https://indonesiaepic.test" },
    );
    expect(missB2b).toEqual(hit);
    expect(sentEmails).toHaveLength(1);

    // 4. CAPTCHA failure -> CAPTCHA_FAILED
    setTurnstileVerifierForTests(async () => false);
    await expectDomainErr(
      requestGuestBookingMagicLink(
        db,
        {
          bookingReference: guestBooking.bookingReference,
          email: "nadia@example.test",
          locale: "en",
        },
        { clientIp: "198.51.100.63", publicOrigin: "https://indonesiaepic.test" },
      ),
      "CAPTCHA_FAILED",
    );

    // 5. Rate limit exceeded (LOOKUP_RATE_LIMIT_PER_MINUTE = 4) -> RATE_LIMITED
    setTurnstileVerifierForTests(async () => true);
    for (let i = 0; i < 4; i++) {
      await requestGuestBookingMagicLink(
        db,
        {
          bookingReference: "TRV-20261214-ZZZZZ1",
          email: `probe${i}@example.test`,
          locale: "en",
        },
        { clientIp: "198.51.100.77", publicOrigin: "https://indonesiaepic.test" },
      );
    }
    await expectDomainErr(
      requestGuestBookingMagicLink(
        db,
        {
          bookingReference: "TRV-20261214-ZZZZZ1",
          email: "probe99@example.test",
          locale: "en",
        },
        { clientIp: "198.51.100.77", publicOrigin: "https://indonesiaepic.test" },
      ),
      "RATE_LIMITED",
    );
  });
});

describe("Post-Booking Account Linking & B2B Isolation (Phase 5 Acceptance Criterion 3, C8)", () => {
  it("blocks unverified accounts and links only b2c_guest bookings (never b2b_partner bookings)", async () => {
    const schedule = await insertSchedule(db, { capacity: 12 });
    const sharedEmail = "arif.traveler@example.test";

    const guest1 = await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(schedule.id, 1, 0, {
          contact: { name: "Arif", email: sharedEmail, phone: "+628150001" },
        }),
        packageTitle: "Komodo",
      },
      testPolicy,
    );
    const guest2 = await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(schedule.id, 2, 0, {
          contact: { name: "Arif", email: "ARIF.TRAVELER@example.test", phone: "+628150001" },
        }),
        packageTitle: "Raja Ampat",
      },
      testPolicy,
    );

    // B2B partner booking using the SAME contact_email for the end traveler!
    const { agency, agent } = await insertAgencyWithAgent(db, { tierName: "Gold" });
    const b2bForSameTraveler = await createBooking(
      db,
      {
        actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
        request: bookingRequest(schedule.id, 1, 0, {
          contact: { name: "Arif (Agency Client)", email: sharedEmail, phone: "+628150001" },
        }),
        packageTitle: "Ubud",
      },
      testPolicy,
    );

    // Create unverified customer account
    const [customerRow] = await db
      .insert(schema.users)
      .values({
        email: sharedEmail,
        fullName: "Arif Traveler",
        role: "customer",
        isActive: true,
        emailVerifiedAt: null,
      })
      .returning();

    const unverifiedActor: SessionUser = {
      id: customerRow!.id,
      email: customerRow!.email,
      fullName: customerRow!.fullName,
      role: "customer",
      partnerAgencyId: null,
      isActive: true,
      emailVerifiedAt: null,
    };

    // Unverified account MUST be blocked with EMAIL_NOT_VERIFIED
    await expectDomainErr(linkVerifiedGuestBookings(db, unverifiedActor), "EMAIL_NOT_VERIFIED");

    // Mark email verified in DB
    const verifiedDate = new Date();
    await db
      .update(schema.users)
      .set({ emailVerifiedAt: verifiedDate })
      .where(eq(schema.users.id, customerRow!.id));

    const verifiedActor: SessionUser = { ...unverifiedActor, emailVerifiedAt: verifiedDate };

    const dashboardBefore = await getCustomerDashboardData(db, verifiedActor);
    expect(dashboardBefore.claimableGuestBookingsCount).toBe(2);

    const linked = await linkVerifiedGuestBookings(db, verifiedActor);
    expect(linked.linkedCount).toBe(2);
    expect(linked.bookingReferences.sort()).toEqual(
      [guest1.bookingReference, guest2.bookingReference].sort(),
    );

    // Re-running is idempotent (0 left to link)
    const linkedAgain = await linkVerifiedGuestBookings(db, verifiedActor);
    expect(linkedAgain.linkedCount).toBe(0);

    // Customer booking list contains ONLY the 2 linked B2C bookings
    const myBookings = await listCustomerBookings(db, verifiedActor);
    expect(myBookings.map((b) => b.bookingReference).sort()).toEqual(
      [guest1.bookingReference, guest2.bookingReference].sort(),
    );

    // B2B booking sharing the email MUST remain strictly owned by the B2B agency
    const [b2bAfter] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, b2bForSameTraveler.id));
    expect(b2bAfter?.bookingChannel).toBe("b2b_partner");
    expect(b2bAfter?.partnerAgencyId).toBe(agency.id);
    expect(b2bAfter?.userId).toBe(agent.id);
  });
});

describe("Pre-Cutoff Participant KTP/Passport Completion (Phase 5 Acceptance Criterion 4, B-07)", () => {
  it("updates KTP/Passport & dietary notes via magic link before cutoff and blocks edits after cutoff", async () => {
    const schedule = await insertSchedule(db, {
      capacity: 6,
      bookingCutoffAt: new Date(Date.now() + 5 * 86_400_000),
    });

    const guestBooking = await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(schedule.id, 1, 1, {
          contact: { name: "Citra", email: "citra@example.test", phone: "+628188888" },
        }),
        packageTitle: "Bromo",
      },
      testPolicy,
    );

    sentEmails = [];
    await requestGuestBookingMagicLink(
      db,
      {
        bookingReference: guestBooking.bookingReference,
        email: "citra@example.test",
        locale: "id",
      },
      { clientIp: "198.51.100.88", publicOrigin: "https://indonesiaepic.test" },
    );

    const rawToken = extractMagicTokenFromEmail(sentEmails[0]!.text);
    const detail = await getBookingDetailByMagicToken(db, rawToken);
    expect(detail.canEditParticipants).toBe(true);
    expect(detail.participants).toHaveLength(2);

    // Without token or session -> FORBIDDEN
    await expectDomainErr(
      updateB2cBookingParticipants(
        db,
        guestBooking.id,
        {
          participants: detail.participants.map((p) => ({
            id: p.id,
            fullName: p.fullName,
            identityNumber: "3171000000000001",
          })),
        },
        null,
      ),
      "FORBIDDEN",
    );

    // Valid magic token before cutoff -> succeeds
    const updated = await updateB2cBookingParticipants(
      db,
      guestBooking.id,
      {
        accessToken: rawToken,
        participants: [
          {
            id: detail.participants[0]!.id,
            fullName: "Citra Maharani",
            identityNumber: "3171234567890001",
            specialRequests: "Halal, no peanuts",
          },
          {
            id: detail.participants[1]!.id,
            fullName: "Rafi Maharani",
            identityNumber: "A9876543",
            specialRequests: null,
          },
        ],
      },
      null,
    );

    expect(updated.participants[0]).toMatchObject({
      fullName: "Citra Maharani",
      identityNumber: "3171234567890001",
      specialRequests: "Halal, no peanuts",
    });

    // Move booking_cutoff_at into the past -> edits MUST be blocked with BOOKING_CUTOFF_PASSED
    await db
      .update(schema.tourSchedules)
      .set({ bookingCutoffAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.tourSchedules.id, schedule.id));

    await expectDomainErr(
      updateB2cBookingParticipants(
        db,
        guestBooking.id,
        {
          accessToken: rawToken,
          participants: updated.participants.map((p) => ({
            id: p.id,
            fullName: "Late Change Attempt",
            identityNumber: p.identityNumber,
          })),
        },
        null,
      ),
      "BOOKING_CUTOFF_PASSED",
    );
  });
});
