import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { rowsOf, type Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import { cancelBooking, createBooking, expirePendingBookings } from "@/server/services/booking-service";
import { findScheduleCapacityDrift, releaseCapacity } from "@/server/services/capacity-service";
import {
  bookingRequest,
  createTestDb,
  insertAgencyWithAgent,
  insertCustomer,
  insertSchedule,
  testPolicy,
  type TestDb,
} from "../support/db";

let t: TestDb;
let db: Db;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t?.close());

async function reservedSlots(scheduleId: string) {
  const [s] = await db.select().from(schema.tourSchedules).where(eq(schema.tourSchedules.id, scheduleId));
  return s!.reservedSlots;
}

async function expectDomainError(p: Promise<unknown>, code: Parameters<typeof isDomainError>[1]) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isDomainError(err, code), `expected DomainError ${code}, got ${String(err)}`).toBe(true);
}

async function expectDbError(p: Promise<unknown>, pattern: RegExp) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err, "expected a database error").not.toBeNull();
  const text = `${(err as Error).message} ${String((err as { cause?: Error }).cause?.message ?? "")}`;
  expect(text).toMatch(pattern);
}

describe("B2C booking creation (FR-05, FR-14)", () => {
  it("reserves capacity, snapshots public prices and holds for 30 minutes", async () => {
    const schedule = await insertSchedule(db);
    const booking = await createBooking(
      db,
      { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 1), packageTitle: "Bromo Sunrise" },
      testPolicy,
    );

    expect(booking.status).toBe("pending_payment");
    expect(booking.priceSource).toBe("public");
    expect(booking.totalAmount).toBe(2 * 2_000_000 + 1_500_000);
    expect(booking.totalPublicAmount).toBe(booking.totalAmount);
    expect(await reservedSlots(schedule.id)).toBe(3);

    const holdMinutes = (booking.expiresAt!.getTime() - Date.now()) / 60_000;
    expect(holdMinutes).toBeGreaterThan(28);
    expect(holdMinutes).toBeLessThanOrEqual(30.1);

    const participants = await db
      .select()
      .from(schema.bookingParticipants)
      .where(eq(schema.bookingParticipants.bookingId, booking.id));
    expect(participants).toHaveLength(3);

    const history = await db
      .select()
      .from(schema.bookingStatusHistory)
      .where(eq(schema.bookingStatusHistory.bookingId, booking.id));
    expect(history.map((h) => h.newStatus)).toEqual(["pending_payment"]);
  });

  it("links registered customers via user_id", async () => {
    const schedule = await insertSchedule(db);
    const user = await insertCustomer(db);
    const booking = await createBooking(
      db,
      { actor: { channel: "b2c_registered", userId: user.id }, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" },
      testPolicy,
    );
    expect(booking.bookingChannel).toBe("b2c_registered");
  });

  it("rejects when pax exceeds remaining capacity (BR-2)", async () => {
    const schedule = await insertSchedule(db, { capacity: 3 });
    await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 0), packageTitle: "X" }, testPolicy);
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 0), packageTitle: "X" }, testPolicy),
      "CAPACITY_EXCEEDED_OR_UNAVAILABLE",
    );
    expect(await reservedSlots(schedule.id)).toBe(2);
  });

  it("rejects after booking cutoff and on inactive schedules (BR-1)", async () => {
    const past = await insertSchedule(db, { bookingCutoffAt: new Date(Date.now() - 60_000) });
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(past.id), packageTitle: "X" }, testPolicy),
      "CAPACITY_EXCEEDED_OR_UNAVAILABLE",
    );
    const inactive = await insertSchedule(db, { status: "inactive" });
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(inactive.id), packageTitle: "X" }, testPolicy),
      "CAPACITY_EXCEEDED_OR_UNAVAILABLE",
    );
  });

  it("rejects bank transfer, DP and credit for B2C under current decisions", async () => {
    const schedule = await insertSchedule(db);
    const actor = { channel: "b2c_guest" } as const;
    await expectDomainError(
      createBooking(db, { actor, request: bookingRequest(schedule.id, 1, 0, { paymentMethod: "bank_transfer_manual" }), packageTitle: "X" }, testPolicy),
      "PAYMENT_METHOD_NOT_ALLOWED",
    );
    await expectDomainError(
      createBooking(db, { actor, request: bookingRequest(schedule.id, 1, 0, { paymentPlan: "dp" }), packageTitle: "X" }, testPolicy),
      "PAYMENT_PLAN_NOT_ALLOWED",
    );
    expect(await reservedSlots(schedule.id)).toBe(0);
  });

  it("never oversells under 200 concurrent reservations on capacity 10 (shared B2C + B2B pool)", async () => {
    const schedule = await insertSchedule(db, { capacity: 10 });
    const { agency, agent } = await insertAgencyWithAgent(db, { tierName: "Gold" });
    const attempts = Array.from({ length: 200 }, (_, idx) =>
      createBooking(
        db,
        {
          actor:
            idx % 2 === 0
              ? { channel: "b2c_guest" }
              : { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
          request: bookingRequest(schedule.id, 1, 0),
          packageTitle: "X",
        },
        testPolicy,
      ),
    );
    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(190);
    expect(await reservedSlots(schedule.id)).toBe(10);
    expect(await findScheduleCapacityDrift(db)).toEqual([]);
  });
});

describe("B2B booking & pricing (FR-04, FR-11)", () => {
  it("applies tier discount rounded to nearest Rp 1,000 and snapshots tier", async () => {
    const schedule = await insertSchedule(db, { publicPriceAdult: 1_234_500, publicPriceChild: 999_999 });
    const { agency, agent } = await insertAgencyWithAgent(db, { tierName: "Silver" }); // 15%
    const booking = await createBooking(
      db,
      {
        actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
        request: bookingRequest(schedule.id, 2, 1, { agencyBookingRef: "CLIENT-77" }),
        packageTitle: "Bromo",
      },
      testPolicy,
    );
    expect(booking.priceSource).toBe("tier_discount");
    expect(booking.unitAppliedPriceAdult).toBe(1_049_000); // 1,049,325
    expect(booking.unitAppliedPriceChild).toBe(850_000); // 849,999.15
    expect(booking.totalAmount).toBe(2 * 1_049_000 + 850_000);
    expect(booking.totalPublicAmount).toBe(2 * 1_234_500 + 999_999);

    const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, booking.id));
    expect(row!.pricingTierSnapshot).toBe("Silver");
    expect(row!.appliedDiscountPercent).toBe(15);
    expect(row!.partnerAgencyId).toBe(agency.id);
    expect(row!.agencyBookingRef).toBe("CLIENT-77");
  });

  it("prefers agency override, then tier override", async () => {
    const schedule = await insertSchedule(db);
    const { agency, agent, tier } = await insertAgencyWithAgent(db, { tierName: "Gold" });
    const actor = { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id } as const;

    await db.insert(schema.schedulePartnerPrices).values({ scheduleId: schedule.id, tierId: tier.id, netPriceAdult: 1_700_000, netPriceChild: 1_100_000 });
    const viaTier = await createBooking(db, { actor, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" }, testPolicy);
    expect(viaTier.priceSource).toBe("tier_override");
    expect(viaTier.unitAppliedPriceAdult).toBe(1_700_000);

    await db.insert(schema.schedulePartnerPrices).values({ scheduleId: schedule.id, partnerAgencyId: agency.id, netPriceAdult: 1_550_000, netPriceChild: 1_000_000 });
    const viaAgency = await createBooking(db, { actor, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" }, testPolicy);
    expect(viaAgency.priceSource).toBe("agency_override");
    expect(viaAgency.unitAppliedPriceAdult).toBe(1_550_000);
  });

  it("does not apply another agency's contract rate (tenant isolation)", async () => {
    const schedule = await insertSchedule(db);
    const a = await insertAgencyWithAgent(db, { tierName: "Bronze" });
    const b = await insertAgencyWithAgent(db, { tierName: "Bronze" });
    await db.insert(schema.schedulePartnerPrices).values({ scheduleId: schedule.id, partnerAgencyId: a.agency.id, netPriceAdult: 1, netPriceChild: 1 });
    const booking = await createBooking(
      db,
      { actor: { channel: "b2b_partner", userId: b.agent.id, partnerAgencyId: b.agency.id }, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" },
      testPolicy,
    );
    expect(booking.priceSource).toBe("tier_discount");
    expect(booking.unitAppliedPriceAdult).toBe(1_800_000);
  });

  it("uses the 24h hold for manual bank transfer", async () => {
    const schedule = await insertSchedule(db);
    const { agency, agent } = await insertAgencyWithAgent(db);
    const booking = await createBooking(
      db,
      {
        actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
        request: bookingRequest(schedule.id, 1, 0, { paymentMethod: "bank_transfer_manual" }),
        packageTitle: "X",
      },
      testPolicy,
    );
    const hours = (booking.expiresAt!.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24.01);
  });

  it.each(["pending_approval", "rejected", "suspended"] as const)("blocks %s agencies (BR-4)", async (status) => {
    const schedule = await insertSchedule(db);
    const { agency, agent } = await insertAgencyWithAgent(db, { status });
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id }, request: bookingRequest(schedule.id), packageTitle: "X" }, testPolicy),
      "AGENCY_NOT_APPROVED",
    );
    expect(await reservedSlots(schedule.id)).toBe(0);
  });

  it("blocks deactivated agents and agents of another agency", async () => {
    const schedule = await insertSchedule(db);
    const inactive = await insertAgencyWithAgent(db, { agentActive: false });
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2b_partner", userId: inactive.agent.id, partnerAgencyId: inactive.agency.id }, request: bookingRequest(schedule.id), packageTitle: "X" }, testPolicy),
      "AGENCY_NOT_APPROVED",
    );
    const a = await insertAgencyWithAgent(db);
    const b = await insertAgencyWithAgent(db);
    await expectDomainError(
      createBooking(db, { actor: { channel: "b2b_partner", userId: a.agent.id, partnerAgencyId: b.agency.id }, request: bookingRequest(schedule.id), packageTitle: "X" }, testPolicy),
      "AGENCY_NOT_APPROVED",
    );
  });
});

describe("Expiration worker (FR-16)", () => {
  it("expires overdue pending bookings once and releases slots exactly once", async () => {
    const schedule = await insertSchedule(db);
    const a = await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 1), packageTitle: "X" }, testPolicy);
    const b = await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" }, testPolicy);
    await db.insert(schema.payments).values({
      bookingId: a.id,
      paymentType: "full",
      paymentMethod: "doku",
      provider: "DOKU",
      idempotencyKey: `idem-${a.id}`,
      invoiceNumber: `PAY-${a.id}`,
      amount: a.totalAmount,
    });
    expect(await reservedSlots(schedule.id)).toBe(4);

    await db.update(schema.bookings).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(schema.bookings.id, a.id));

    await expirePendingBookings(db);
    expect(await reservedSlots(schedule.id)).toBe(1);
    expect(await expirePendingBookings(db)).toBe(0); // idempotent
    expect(await reservedSlots(schedule.id)).toBe(1);

    const [expired] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, a.id));
    const [stillPending] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, b.id));
    expect(expired!.status).toBe("expired");
    expect(stillPending!.status).toBe("pending_payment");

    const [payment] = await db.select().from(schema.payments).where(eq(schema.payments.bookingId, a.id));
    expect(payment!.status).toBe("expired");

    const history = await db.select().from(schema.bookingStatusHistory).where(eq(schema.bookingStatusHistory.bookingId, a.id));
    expect(history.map((h) => h.newStatus)).toEqual(["pending_payment", "expired"]);
  });
});

describe("Manual cancellation (B-04)", () => {
  it("releases capacity once and audits", async () => {
    const schedule = await insertSchedule(db);
    const booking = await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 0), packageTitle: "X" }, testPolicy);
    const result = await cancelBooking(db, { bookingId: booking.id, actorUserId: null, reason: "Customer request" });
    expect(result).toMatchObject({ previousStatus: "pending_payment", releasedSlots: 2 });
    expect(await reservedSlots(schedule.id)).toBe(0);

    await expectDomainError(cancelBooking(db, { bookingId: booking.id, actorUserId: null, reason: "again" }), "BOOKING_NOT_CANCELLABLE");
    expect(await reservedSlots(schedule.id)).toBe(0);

    const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, booking.id));
    expect(audits).toHaveLength(1);
  });

  it("refuses to cancel expired bookings (slots already released)", async () => {
    const schedule = await insertSchedule(db);
    const booking = await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" }, testPolicy);
    await db.update(schema.bookings).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(schema.bookings.id, booking.id));
    await expirePendingBookings(db);
    await expectDomainError(cancelBooking(db, { bookingId: booking.id, actorUserId: null, reason: "x" }), "BOOKING_NOT_CANCELLABLE");
    expect(await reservedSlots(schedule.id)).toBe(0);
  });

  it("reports unknown bookings", async () => {
    await expectDomainError(
      cancelBooking(db, { bookingId: "00000000-0000-4000-8000-000000000000", actorUserId: null, reason: "x" }),
      "BOOKING_NOT_FOUND",
    );
  });
});

describe("Database invariants", () => {
  async function newBooking() {
    const schedule = await insertSchedule(db);
    return createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 1, 0), packageTitle: "X" }, testPolicy);
  }

  it("enforces the booking status state machine (D11)", async () => {
    const booking = await newBooking();
    await expectDbError(
      db.update(schema.bookings).set({ status: "completed" }).where(eq(schema.bookings.id, booking.id)),
      /INVALID_BOOKING_STATUS_TRANSITION/,
    );
    await db.update(schema.bookings).set({ status: "confirmed" }).where(eq(schema.bookings.id, booking.id));
    await db.update(schema.bookings).set({ status: "completed" }).where(eq(schema.bookings.id, booking.id));
    await expectDbError(
      db.update(schema.bookings).set({ status: "pending_payment" }).where(eq(schema.bookings.id, booking.id)),
      /INVALID_BOOKING_STATUS_TRANSITION/,
    );
  });

  it("makes price/title snapshots immutable (BR-5)", async () => {
    const booking = await newBooking();
    await expectDbError(
      db.update(schema.bookings).set({ totalAmount: 1 }).where(eq(schema.bookings.id, booking.id)),
      /BOOKING_SNAPSHOT_IMMUTABLE/,
    );
    await expectDbError(
      db.update(schema.bookings).set({ packageTitleSnapshot: "Edited" }).where(eq(schema.bookings.id, booking.id)),
      /BOOKING_SNAPSHOT_IMMUTABLE/,
    );
  });

  it("forbids hard deletes of financial records (BR-10)", async () => {
    const booking = await newBooking();
    await expectDbError(db.delete(schema.bookings).where(eq(schema.bookings.id, booking.id)), /HARD_DELETE_FORBIDDEN/);
  });

  it("rejects B2B bookings whose booker belongs to another agency (D3)", async () => {
    const schedule = await insertSchedule(db);
    const a = await insertAgencyWithAgent(db);
    const b = await insertAgencyWithAgent(db);
    await expectDbError(
      db.insert(schema.bookings).values({
        bookingReference: "TRV-20270101-AAAAAA",
        bookingChannel: "b2b_partner",
        userId: a.agent.id,
        partnerAgencyId: b.agency.id,
        scheduleId: schedule.id,
        wpPackageId: "101",
        packageTitleSnapshot: "X",
        contactName: "X",
        contactEmail: "x@x.test",
        contactPhone: "1",
        adultCount: 1,
        unitPublicPriceAdult: 1,
        unitPublicPriceChild: 1,
        unitAppliedPriceAdult: 1,
        unitAppliedPriceChild: 1,
        totalPublicAmount: 1,
        totalAmount: 1,
        expiresAt: new Date(Date.now() + 60_000),
      }),
      /B2B_BOOKER_AGENCY_MISMATCH/,
    );
  });

  it("enforces capacity bounds and releaseCapacity never goes negative", async () => {
    const schedule = await insertSchedule(db, { capacity: 5 });
    await expectDbError(
      db.update(schema.tourSchedules).set({ reservedSlots: 6 }).where(eq(schema.tourSchedules.id, schedule.id)),
      /chk_schedule_reserved/,
    );
    await expectDbError(
      db.update(schema.tourSchedules).set({ reservedSlots: -1 }).where(eq(schema.tourSchedules.id, schedule.id)),
      /chk_schedule_reserved/,
    );
    await expectDomainError(releaseCapacity(db, { scheduleId: schedule.id, pax: 1 }), "CAPACITY_DRIFT_DETECTED");
  });

  it("enforces every cross-column constraint in DATABASE.md §5", async () => {
    const schedule = await insertSchedule(db, { capacity: 5 });
    const { agency, agent, tier } = await insertAgencyWithAgent(db);
    const customer = await insertCustomer(db);

    // §5.1 Partner Override Target Exclusivity (neither & both rejected)
    await expectDbError(
      db.insert(schema.schedulePartnerPrices).values({
        scheduleId: schedule.id,
        tierId: tier.id,
        partnerAgencyId: agency.id,
        netPriceAdult: 1,
        netPriceChild: 1,
      }),
      /chk_partner_price_target/,
    );
    await expectDbError(
      db.insert(schema.schedulePartnerPrices).values({
        scheduleId: schedule.id,
        tierId: null,
        partnerAgencyId: null,
        netPriceAdult: 1,
        netPriceChild: 1,
      }),
      /chk_partner_price_target/,
    );

    // §5.2 Unique Override Per Schedule Target (partial unique indexes)
    await db
      .insert(schema.schedulePartnerPrices)
      .values({ scheduleId: schedule.id, tierId: tier.id, netPriceAdult: 1000, netPriceChild: 500 });
    await expectDbError(
      db
        .insert(schema.schedulePartnerPrices)
        .values({ scheduleId: schedule.id, tierId: tier.id, netPriceAdult: 2000, netPriceChild: 1000 }),
      /uq_schedule_tier_price/,
    );
    await db
      .insert(schema.schedulePartnerPrices)
      .values({ scheduleId: schedule.id, partnerAgencyId: agency.id, netPriceAdult: 1000, netPriceChild: 500 });
    await expectDbError(
      db
        .insert(schema.schedulePartnerPrices)
        .values({ scheduleId: schedule.id, partnerAgencyId: agency.id, netPriceAdult: 2000, netPriceChild: 1000 }),
      /uq_schedule_agency_price/,
    );

    // §5.3 Channel & Agency Consistency (chk_booking_channel_identity)
    const baseBooking = {
      scheduleId: schedule.id,
      wpPackageId: "101",
      packageTitleSnapshot: "X",
      contactName: "X",
      contactEmail: "x@x.test",
      contactPhone: "123456",
      adultCount: 1,
      unitPublicPriceAdult: 1,
      unitPublicPriceChild: 1,
      unitAppliedPriceAdult: 1,
      unitAppliedPriceChild: 1,
      totalPublicAmount: 1,
      totalAmount: 1,
      expiresAt: new Date(Date.now() + 60_000),
    };
    await expectDbError(
      db.insert(schema.bookings).values({
        ...baseBooking,
        bookingReference: "TRV-20270101-BBBB01",
        bookingChannel: "b2c_guest",
        userId: customer.id,
      }),
      /chk_booking_channel_identity/,
    );
    await expectDbError(
      db.insert(schema.bookings).values({
        ...baseBooking,
        bookingReference: "TRV-20270101-BBBB02",
        bookingChannel: "b2c_registered",
        userId: null,
      }),
      /chk_booking_channel_identity/,
    );
    await expectDbError(
      db.insert(schema.bookings).values({
        ...baseBooking,
        bookingReference: "TRV-20270101-BBBB03",
        bookingChannel: "b2c_registered",
        userId: agent.id,
        partnerAgencyId: agency.id,
      }),
      /chk_booking_channel_identity/,
    );
    await expectDbError(
      db.insert(schema.bookings).values({
        ...baseBooking,
        bookingReference: "TRV-20270101-BBBB04",
        bookingChannel: "b2b_partner",
        userId: null,
        partnerAgencyId: agency.id,
      }),
      /chk_booking_channel_identity/,
    );

    // §5.4 B2B Staff Agency Binding (non-B2B role with partner_agency_id rejected)
    await expectDbError(
      db.insert(schema.users).values({
        email: "cust-with-agency@x.test",
        fullName: "Bad",
        role: "customer",
        partnerAgencyId: agency.id,
      }),
      /chk_b2b_user_agency/,
    );

    // §5.5 Down Payment Configuration Consistency (chk_schedule_dp_config)
    await expectDbError(
      insertSchedule(db, { allowDp: false, dpPercentage: 30 }),
      /chk_schedule_dp_config/,
    );
    await expectDbError(
      insertSchedule(db, { allowDp: true, dpPercentage: null }),
      /chk_schedule_dp_config/,
    );
  });

  it("enforces case-insensitive unique user email and B2B agency binding", async () => {
    await db.insert(schema.users).values({ email: "Dup@Example.test", fullName: "A" });
    await expectDbError(db.insert(schema.users).values({ email: "dup@example.TEST", fullName: "B" }), /uq_users_email_lower/);
    await expectDbError(db.insert(schema.users).values({ email: "agent-noagency@x.test", fullName: "C", role: "agency_agent" }), /chk_b2b_user_agency/);
  });

  it("reports capacity drift via v_schedule_capacity_drift (R9)", async () => {
    const schedule = await insertSchedule(db);
    await createBooking(db, { actor: { channel: "b2c_guest" }, request: bookingRequest(schedule.id, 2, 0), packageTitle: "X" }, testPolicy);
    const check = async () =>
      rowsOf<{ schedule_id: string }>(await db.execute(sql`SELECT schedule_id FROM v_schedule_capacity_drift WHERE schedule_id = ${schedule.id}`));
    expect(await check()).toHaveLength(0);
    await db.update(schema.tourSchedules).set({ reservedSlots: 5 }).where(eq(schema.tourSchedules.id, schedule.id));
    expect(await check()).toHaveLength(1);
  });

  it("seeds placeholder partner tiers", async () => {
    const tiers = await db.select().from(schema.partnerTiers);
    expect(tiers.map((t) => [t.name, t.defaultDiscountPercent]).sort()).toEqual([
      ["Bronze", 10],
      ["Gold", 20],
      ["Silver", 15],
    ]);
  });
});
