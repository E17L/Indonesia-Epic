import { and, eq, or, sql } from "drizzle-orm";
import {
  auditLogs,
  bookingParticipants,
  bookings,
  bookingStatusHistory,
  partnerAgencies,
  partnerTiers,
  payments,
  schedulePartnerPrices,
  users,
  type BookingChannel,
  type BookingStatus,
  type PriceSource,
} from "@/server/db/schema";
import { pgErrorInfo, rowsOf, type Db, type Tx } from "@/server/db/types";
import { generateBookingReference } from "@/server/domain/booking-reference";
import type { BookingRequest } from "@/server/domain/booking-schemas";
import { DomainError } from "@/server/domain/errors";
import { computeTotal, resolveB2bUnitPrices, type ResolvedUnitPrices } from "@/server/domain/pricing";
import { releaseCapacity, reserveCapacity } from "@/server/services/capacity-service";

export interface BookingPolicy {
  holdMinutesDoku: number;
  holdMinutesBankTransfer: number;
  roundingUnit: number;
  featureDp: boolean;
  featureB2bCredit: boolean;
}

/**
 * Identity of the booker. MUST be derived from the verified server session,
 * never from the request body (SYSTEM_ARCHITECTURE.md §4.1).
 */
export type BookingActor =
  | { channel: "b2c_guest" }
  | { channel: "b2c_registered"; userId: string }
  | { channel: "b2b_partner"; userId: string; partnerAgencyId: string };

export interface CreateBookingInput {
  actor: BookingActor;
  request: BookingRequest;
  /** Title from WordPress after verifying the package is `published` (FR-14). */
  packageTitle: string;
}

export interface CreatedBooking {
  id: string;
  bookingReference: string;
  bookingChannel: BookingChannel;
  status: BookingStatus;
  totalAmount: number;
  totalPublicAmount: number;
  unitAppliedPriceAdult: number;
  unitAppliedPriceChild: number;
  priceSource: PriceSource;
  expiresAt: Date | null;
}

const MAX_REFERENCE_ATTEMPTS = 3;

function assertPolicy(actor: BookingActor, req: BookingRequest, policy: BookingPolicy) {
  if (actor.channel !== "b2b_partner" && req.paymentMethod !== "doku") {
    // DECISIONS.md B-02: bank transfer is a B2B-only method.
    throw new DomainError("PAYMENT_METHOD_NOT_ALLOWED", "B2C bookings must be paid via DOKU");
  }
  if (req.paymentPlan === "dp" && !policy.featureDp) {
    throw new DomainError("PAYMENT_PLAN_NOT_ALLOWED", "Down payment is disabled (DECISIONS.md B-03)");
  }
  if (req.paymentPlan === "b2b_credit") {
    // Credit flow is deferred (B-02a); a dedicated transaction will be added when enabled.
    throw new DomainError("PAYMENT_PLAN_NOT_ALLOWED", "B2B credit is not enabled");
  }
  if (actor.channel !== "b2b_partner" && req.agencyBookingRef) {
    throw new DomainError("VALIDATION_FAILED", "agencyBookingRef is only valid for partner bookings");
  }
}

interface AgencyPricingContext {
  agencyId: string;
  tierId: string;
  tierName: string;
  tierDiscountPercent: number;
}

async function loadApprovedAgency(tx: Tx, actor: Extract<BookingActor, { channel: "b2b_partner" }>) {
  const rows = await tx
    .select({
      agencyId: partnerAgencies.id,
      tierId: partnerTiers.id,
      tierName: partnerTiers.name,
      tierDiscountPercent: partnerTiers.defaultDiscountPercent,
    })
    .from(partnerAgencies)
    .innerJoin(partnerTiers, eq(partnerTiers.id, partnerAgencies.tierId))
    .innerJoin(
      users,
      and(eq(users.partnerAgencyId, partnerAgencies.id), eq(users.id, actor.userId), eq(users.isActive, true)),
    )
    .where(and(eq(partnerAgencies.id, actor.partnerAgencyId), eq(partnerAgencies.status, "approved")))
    .for("share", { of: partnerAgencies });
  const agency = rows[0];
  if (!agency) throw new DomainError("AGENCY_NOT_APPROVED");
  return agency satisfies AgencyPricingContext;
}

async function resolvePrices(
  tx: Tx,
  schedule: { id: string; publicPriceAdult: number; publicPriceChild: number },
  agency: AgencyPricingContext | null,
  policy: BookingPolicy,
): Promise<ResolvedUnitPrices> {
  if (!agency) {
    return {
      unitAdult: schedule.publicPriceAdult,
      unitChild: schedule.publicPriceChild,
      priceSource: "public",
      appliedDiscountPercent: null,
    };
  }
  const overrides = await tx
    .select()
    .from(schedulePartnerPrices)
    .where(
      and(
        eq(schedulePartnerPrices.scheduleId, schedule.id),
        or(
          eq(schedulePartnerPrices.partnerAgencyId, agency.agencyId),
          eq(schedulePartnerPrices.tierId, agency.tierId),
        ),
      ),
    );
  const agencyOverride = overrides.find((o) => o.partnerAgencyId === agency.agencyId) ?? null;
  const tierOverride = overrides.find((o) => o.tierId === agency.tierId) ?? null;
  return resolveB2bUnitPrices({
    publicPriceAdult: schedule.publicPriceAdult,
    publicPriceChild: schedule.publicPriceChild,
    tierDiscountPercent: agency.tierDiscountPercent,
    agencyOverride,
    tierOverride,
    roundingUnit: policy.roundingUnit,
  });
}

async function createBookingOnce(db: Db, input: CreateBookingInput, policy: BookingPolicy): Promise<CreatedBooking> {
  const { actor, request: req } = input;
  const pax = req.adultCount + req.childCount;
  const holdMinutes = req.paymentMethod === "bank_transfer_manual" ? policy.holdMinutesBankTransfer : policy.holdMinutesDoku;

  return db.transaction(async (tx) => {
    const agency = actor.channel === "b2b_partner" ? await loadApprovedAgency(tx, actor) : null;

    // Atomic conditional reservation on the shared pool (DATABASE.md §7.1).
    // Prices are read from the same locked row to avoid stale-price races (R6).
    const schedule = await reserveCapacity(tx, { scheduleId: req.scheduleId, pax });

    const prices = await resolvePrices(tx, schedule, agency, policy);
    const totalAmount = computeTotal(prices.unitAdult, prices.unitChild, req.adultCount, req.childCount);
    const totalPublicAmount = computeTotal(
      schedule.publicPriceAdult,
      schedule.publicPriceChild,
      req.adultCount,
      req.childCount,
    );

    const [booking] = await tx
      .insert(bookings)
      .values({
        bookingReference: generateBookingReference(),
        bookingChannel: actor.channel,
        userId: actor.channel === "b2c_guest" ? null : actor.userId,
        partnerAgencyId: agency?.agencyId ?? null,
        agencyBookingRef: req.agencyBookingRef ?? null,
        scheduleId: schedule.id,
        wpPackageId: schedule.wpPackageId,
        packageTitleSnapshot: input.packageTitle,
        contactName: req.contact.name,
        contactEmail: req.contact.email,
        contactPhone: req.contact.phone,
        adultCount: req.adultCount,
        childCount: req.childCount,
        pricingTierSnapshot: agency?.tierName ?? null,
        priceSource: prices.priceSource,
        appliedDiscountPercent: prices.appliedDiscountPercent,
        unitPublicPriceAdult: schedule.publicPriceAdult,
        unitPublicPriceChild: schedule.publicPriceChild,
        unitAppliedPriceAdult: prices.unitAdult,
        unitAppliedPriceChild: prices.unitChild,
        totalPublicAmount,
        totalAmount,
        currency: schedule.currency,
        paymentPlan: req.paymentPlan,
        status: "pending_payment",
        expiresAt: sql`now() + make_interval(mins => ${holdMinutes}::int)`,
      })
      .returning();
    if (!booking) throw new Error("Booking insert returned no row");

    await tx.insert(bookingParticipants).values(
      req.participants.map((p) => ({
        bookingId: booking.id,
        fullName: p.fullName,
        participantType: p.participantType,
        identityNumber: p.identityNumber ?? null,
        specialRequests: p.specialRequests ?? null,
      })),
    );

    await tx.insert(bookingStatusHistory).values({
      bookingId: booking.id,
      oldStatus: null,
      newStatus: "pending_payment",
      reason: "Booking created",
      changedBy: actor.channel === "b2c_guest" ? null : actor.userId,
    });

    return {
      id: booking.id,
      bookingReference: booking.bookingReference,
      bookingChannel: booking.bookingChannel,
      status: booking.status,
      totalAmount: booking.totalAmount,
      totalPublicAmount: booking.totalPublicAmount,
      unitAppliedPriceAdult: booking.unitAppliedPriceAdult,
      unitAppliedPriceChild: booking.unitAppliedPriceChild,
      priceSource: booking.priceSource,
      expiresAt: booking.expiresAt,
    };
  });
}

/**
 * Creates a B2C or B2B booking in `pending_payment`, reserving shared capacity
 * atomically and freezing all price/title snapshots (FR-11, FR-14, BR-1..BR-6).
 * Payment-gateway calls happen *after* this commits (ADR-06).
 */
export async function createBooking(db: Db, input: CreateBookingInput, policy: BookingPolicy): Promise<CreatedBooking> {
  assertPolicy(input.actor, input.request, policy);
  for (let attempt = 1; ; attempt++) {
    try {
      return await createBookingOnce(db, input, policy);
    } catch (err) {
      const info = pgErrorInfo(err);
      const isRefCollision = info.code === "23505" && (info.constraint ?? info.message).includes("booking_reference");
      if (!isRefCollision) throw err;
      if (attempt >= MAX_REFERENCE_ATTEMPTS) throw new DomainError("BOOKING_REFERENCE_COLLISION");
    }
  }
}

export interface CancelBookingInput {
  bookingId: string;
  actorUserId: string | null;
  reason: string;
}

/**
 * Manual admin cancellation (DECISIONS.md B-04). Releases capacity exactly once
 * for seat-holding bookings and writes status history + audit log atomically.
 * Refunds are recorded separately and manually (A7).
 */
export async function cancelBooking(db: Db, input: CancelBookingInput) {
  return db.transaction(async (tx) => {
    const result = await tx.execute(sql`
      WITH prev AS (
        SELECT id, status FROM bookings WHERE id = ${input.bookingId} FOR UPDATE
      )
      UPDATE bookings b
         SET status = 'cancelled'
        FROM prev
       WHERE b.id = prev.id
         AND prev.status IN ('pending_payment', 'partially_paid', 'confirmed', 'completed')
      RETURNING b.id, b.schedule_id, (b.adult_count + b.child_count) AS pax, prev.status AS old_status
    `);
    const row = rowsOf<{ id: string; schedule_id: string; pax: number; old_status: BookingStatus }>(result)[0];
    if (!row) {
      const exists = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.id, input.bookingId));
      throw new DomainError(exists.length ? "BOOKING_NOT_CANCELLABLE" : "BOOKING_NOT_FOUND");
    }
    const pax = Number(row.pax);

    await releaseCapacity(tx, {
      scheduleId: row.schedule_id,
      pax,
      context: { bookingId: row.id },
    });

    await tx
      .update(payments)
      .set({ status: "expired" })
      .where(and(eq(payments.bookingId, row.id), eq(payments.status, "pending")));

    await tx.insert(bookingStatusHistory).values({
      bookingId: row.id,
      oldStatus: row.old_status,
      newStatus: "cancelled",
      reason: input.reason,
      changedBy: input.actorUserId,
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "booking.cancel",
      entityType: "booking",
      entityId: row.id,
      beforeData: { status: row.old_status },
      afterData: { status: "cancelled", releasedSlots: pax },
      reason: input.reason,
    });

    return { bookingId: row.id, previousStatus: row.old_status, releasedSlots: pax };
  });
}

/** Runs the same function pg_cron executes every minute. Returns rows expired. */
export async function expirePendingBookings(db: Db): Promise<number> {
  const result = await db.execute(sql`SELECT expire_pending_bookings() AS expired`);
  return Number(rowsOf<{ expired: number }>(result)[0]?.expired ?? 0);
}
