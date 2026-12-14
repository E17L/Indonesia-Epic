import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { assertRole } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  bookings,
  CAPACITY_HOLDING_STATUSES,
  tourSchedules,
  users,
  type BookingStatus,
} from "@/server/db/schema";
import { rowsOf, type Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { getCurrentSessionUser } from "@/server/services/auth-service";
import {
  assembleCustomerBookingDetail,
  type CustomerBookingDetailDto,
} from "@/server/services/guest-booking-service";

export interface CustomerBookingSummaryDto {
  id: string;
  bookingReference: string;
  packageSlug: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  bookingCutoffAt: string;
  adultCount: number;
  childCount: number;
  totalAmount: number;
  currency: string;
  status: BookingStatus;
  canEditParticipants: boolean;
  createdAt: string;
}

export interface CustomerDashboardDto {
  profile: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    isEmailVerified: boolean;
  };
  bookings: CustomerBookingSummaryDto[];
  claimableGuestBookingsCount: number;
}

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export async function listCustomerBookings(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<CustomerBookingSummaryDto[]> {
  const customer = assertRole(actor, ["customer"]);

  const rows = await db
    .select({
      booking: bookings,
      packageSlug: tourSchedules.packageSlug,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookingCutoffAt: tourSchedules.bookingCutoffAt,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(
      and(
        eq(bookings.userId, customer.id),
        eq(bookings.bookingChannel, "b2c_registered"),
      ),
    )
    .orderBy(desc(bookings.createdAt));

  const nowMs = Date.now();
  return rows.map((r) => ({
    id: r.booking.id,
    bookingReference: r.booking.bookingReference,
    packageSlug: r.packageSlug,
    packageTitle: r.booking.packageTitleSnapshot,
    departureDate: r.departureDate,
    returnDate: r.returnDate,
    bookingCutoffAt: r.bookingCutoffAt.toISOString(),
    adultCount: r.booking.adultCount,
    childCount: r.booking.childCount,
    totalAmount: r.booking.totalAmount,
    currency: r.booking.currency,
    status: r.booking.status,
    canEditParticipants:
      (CAPACITY_HOLDING_STATUSES as readonly string[]).includes(r.booking.status) &&
      r.bookingCutoffAt.getTime() > nowMs,
    createdAt: r.booking.createdAt.toISOString(),
  }));
}

const uuidSchema = z.uuid();

export async function getCustomerBookingDetail(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
): Promise<CustomerBookingDetailDto> {
  const customer = assertRole(actor, ["customer"]);
  const bookingId = uuidSchema.parse(rawBookingId);

  const rows = await db
    .select({
      booking: bookings,
      packageSlug: tourSchedules.packageSlug,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookingCutoffAt: tourSchedules.bookingCutoffAt,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(
      and(
        eq(bookings.id, bookingId),
        eq(bookings.userId, customer.id),
        eq(bookings.bookingChannel, "b2c_registered"),
      ),
    );

  const match = rows[0];
  if (!match) {
    throw new DomainError("BOOKING_NOT_FOUND", "Booking not found");
  }

  return assembleCustomerBookingDetail(db, match.booking, {
    packageSlug: match.packageSlug,
    departureDate: match.departureDate,
    returnDate: match.returnDate,
    bookingCutoffAt: match.bookingCutoffAt,
  });
}

/**
 * Atomically links historical `b2c_guest` bookings matching the user's verified email
 * (`POST /api/me/link-bookings`, `FR-06`, `DECISIONS.md` C8).
 *
 * Security invariants:
 *   1. Requires `users.email_verified_at IS NOT NULL` in PostgreSQL (`EMAIL_NOT_VERIFIED` if null).
 *   2. Touches ONLY `booking_channel = 'b2c_guest' AND user_id IS NULL AND partner_agency_id IS NULL`
 *      so `b2b_partner` bookings sharing an end-traveler email are NEVER linked to a B2C account.
 */
export async function linkVerifiedGuestBookings(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{ linkedCount: number; bookingReferences: string[] }> {
  const customer = assertRole(actor, ["customer"]);

  return db.transaction(async (tx) => {
    const userRows = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, customer.id), eq(users.isActive, true)))
      .for("share");
    const userRow = userRows[0];
    if (!userRow) {
      throw new DomainError("FORBIDDEN", "Customer account is unavailable");
    }

    if (!userRow.emailVerifiedAt) {
      throw new DomainError(
        "EMAIL_NOT_VERIFIED",
        "Verify your email address before linking past guest bookings",
      );
    }

    const linked = await tx
      .update(bookings)
      .set({
        userId: userRow.id,
        bookingChannel: "b2c_registered",
      })
      .where(
        and(
          eq(bookings.bookingChannel, "b2c_guest"),
          isNull(bookings.userId),
          isNull(bookings.partnerAgencyId),
          sql`lower(${bookings.contactEmail}) = lower(${userRow.email})`,
        ),
      )
      .returning({
        id: bookings.id,
        bookingReference: bookings.bookingReference,
      });

    if (linked.length > 0) {
      await tx.insert(auditLogs).values({
        actorUserId: userRow.id,
        action: "customer.link_guest_bookings",
        entityType: "user",
        entityId: userRow.id,
        beforeData: null,
        afterData: {
          linkedCount: linked.length,
          bookingReferences: linked.map((b) => b.bookingReference),
        },
        reason: "Verified email guest booking claim",
      });
    }

    return {
      linkedCount: linked.length,
      bookingReferences: linked.map((b) => b.bookingReference),
    };
  });
}

export async function getCustomerDashboardData(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<CustomerDashboardDto> {
  const customer = assertRole(actor, ["customer"]);

  const [userRows, customerBookings, claimableRes] = await Promise.all([
    db.select().from(users).where(eq(users.id, customer.id)),
    listCustomerBookings(db, customer),
    db.execute(sql`
      SELECT COUNT(*)::int AS cnt
        FROM bookings
       WHERE booking_channel = 'b2c_guest'
         AND user_id IS NULL
         AND partner_agency_id IS NULL
         AND lower(contact_email) = lower(${customer.email})
    `),
  ]);

  const userRow = userRows[0];
  if (!userRow) {
    throw new DomainError("FORBIDDEN", "Customer profile not found");
  }

  return {
    profile: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.fullName,
      phone: userRow.phone,
      isEmailVerified: Boolean(userRow.emailVerifiedAt),
    },
    bookings: customerBookings,
    claimableGuestBookingsCount: Number(rowsOf<{ cnt: number }>(claimableRes)[0]?.cnt ?? 0),
  };
}

/* Request-scoped wrappers for Server Components & Route Handlers */

export async function listCustomerBookingsForCurrentRequest(): Promise<
  CustomerBookingSummaryDto[]
> {
  const actor = await getCurrentSessionUser();
  return listCustomerBookings(requireConfiguredDb(), actor);
}

export async function linkVerifiedGuestBookingsForCurrentRequest() {
  const actor = await getCurrentSessionUser();
  return linkVerifiedGuestBookings(requireConfiguredDb(), actor);
}

export async function getCustomerDashboardForCurrentRequest(): Promise<CustomerDashboardDto | null> {
  const actor = await getCurrentSessionUser();
  if (!actor || !actor.isActive || actor.role !== "customer") return null;
  if (!process.env.DATABASE_URL) {
    return {
      profile: {
        id: actor.id,
        email: actor.email,
        fullName: actor.fullName,
        phone: null,
        isEmailVerified: Boolean(actor.emailVerifiedAt),
      },
      bookings: [],
      claimableGuestBookingsCount: 0,
    };
  }
  return getCustomerDashboardData(getDb(), actor);
}

export async function getCustomerBookingDetailForCurrentRequest(
  bookingId: string,
): Promise<CustomerBookingDetailDto | null> {
  const actor = await getCurrentSessionUser();
  if (!actor || !actor.isActive || actor.role !== "customer" || !process.env.DATABASE_URL) {
    return null;
  }
  try {
    return await getCustomerBookingDetail(getDb(), actor, bookingId);
  } catch (err) {
    if (err instanceof DomainError && err.code === "BOOKING_NOT_FOUND") {
      return null;
    }
    throw err;
  }
}
