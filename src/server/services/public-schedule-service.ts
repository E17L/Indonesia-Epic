import { and, asc, eq, gt, sql } from "drizzle-orm";
import { tourSchedules } from "@/server/db/schema";
import type { Db } from "@/server/db/types";

/**
 * Public B2C schedule projection (FR-03, FR-04, NFR 4.2, R8).
 * Strictly excludes `schedule_partner_prices`, `partner_tiers`, and internal counters.
 */
export interface PublicScheduleDto {
  id: string;
  wpPackageId: string;
  packageSlug: string;
  departureDate: string;
  returnDate: string;
  bookingCutoffAt: string;
  capacity: number;
  availableSlots: number;
  /** Derived (`reservedSlots >= capacity`), per ADR-07 / C6. */
  isFull: boolean;
  publicPriceAdult: number;
  publicPriceChild: number;
  currency: string;
}

export interface ListPublicSchedulesFilter {
  wpPackageId?: string;
  packageSlug?: string;
}

/**
 * Queries active upcoming schedules before `booking_cutoff_at` from the shared pool.
 * Callers on the public channel should also verify that the parent WordPress package
 * is `published` (BR-1).
 */
export async function listPublicSchedules(
  db: Db,
  filter: ListPublicSchedulesFilter,
): Promise<PublicScheduleDto[]> {
  const conditions = [
    eq(tourSchedules.status, "active"),
    gt(tourSchedules.bookingCutoffAt, sql`now()`),
  ];
  if (filter.wpPackageId) {
    conditions.push(eq(tourSchedules.wpPackageId, filter.wpPackageId));
  }
  if (filter.packageSlug) {
    conditions.push(eq(tourSchedules.packageSlug, filter.packageSlug));
  }

  const rows = await db
    .select({
      id: tourSchedules.id,
      wpPackageId: tourSchedules.wpPackageId,
      packageSlug: tourSchedules.packageSlug,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookingCutoffAt: tourSchedules.bookingCutoffAt,
      capacity: tourSchedules.capacity,
      reservedSlots: tourSchedules.reservedSlots,
      publicPriceAdult: tourSchedules.publicPriceAdult,
      publicPriceChild: tourSchedules.publicPriceChild,
      currency: tourSchedules.currency,
    })
    .from(tourSchedules)
    .where(and(...conditions))
    .orderBy(asc(tourSchedules.departureDate));

  return rows.map((r) => {
    const availableSlots = Math.max(0, r.capacity - r.reservedSlots);
    return {
      id: r.id,
      wpPackageId: r.wpPackageId,
      packageSlug: r.packageSlug,
      departureDate: r.departureDate,
      returnDate: r.returnDate,
      bookingCutoffAt: r.bookingCutoffAt.toISOString(),
      capacity: r.capacity,
      availableSlots,
      isFull: availableSlots === 0,
      publicPriceAdult: r.publicPriceAdult,
      publicPriceChild: r.publicPriceChild,
      currency: r.currency,
    };
  });
}
