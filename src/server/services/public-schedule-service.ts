import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getPublishedPackageBySlug, verifyPackagePublished } from "@/server/cms/wordpress-client";
import { getDb } from "@/server/db/client";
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

const packageIdParamSchema = z.object({
  packageId: z.string().trim().min(1).max(100),
});

const packageSlugParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[a-z0-9-]+$/i, "Invalid package slug");

/**
 * Resolves public schedules for `GET /api/schedules?packageId=...`, enforcing
 * WordPress `published` status (`BR-1`) before querying PostgreSQL.
 */
export async function getPublicSchedulesByPackageId(
  rawPackageId: string,
): Promise<{ schedules: PublicScheduleDto[] }> {
  const { packageId } = packageIdParamSchema.parse({ packageId: rawPackageId });
  const publishedPkg = await verifyPackagePublished(packageId);
  if (!publishedPkg || !process.env.DATABASE_URL) {
    return { schedules: [] };
  }
  const schedules = await listPublicSchedules(getDb(), { wpPackageId: publishedPkg.id });
  return { schedules };
}

export type PackageSlugAvailabilityResult =
  | { found: false }
  | { found: true; packageId: string; slug: string; schedules: PublicScheduleDto[] };

/**
 * Resolves public schedules for `GET /api/packages/[slug]/availability`, enforcing
 * WordPress `published` status (`BR-1`).
 */
export async function getPublicPackageAvailabilityBySlug(
  rawSlug: string,
): Promise<PackageSlugAvailabilityResult> {
  const slug = packageSlugParamSchema.parse(rawSlug);
  const pkg = await getPublishedPackageBySlug(slug);
  if (!pkg) {
    return { found: false };
  }
  const schedules = process.env.DATABASE_URL
    ? await listPublicSchedules(getDb(), { wpPackageId: pkg.id })
    : [];
  return { found: true, packageId: pkg.id, slug: pkg.slug, schedules };
}

/**
 * Returns the set of `wpPackageId`s that currently have at least one active
 * upcoming public schedule (before `booking_cutoff_at`).
 * Returns `null` when `DATABASE_URL` is unavailable so catalog cards do not
 * falsely render as unavailable during offline builds.
 */
export async function getActiveSchedulePackageIds(
  wpPackageIds: string[],
): Promise<Set<string> | null> {
  if (!process.env.DATABASE_URL) {
    return null;
  }
  const uniqueIds = [...new Set(wpPackageIds.map((id) => id.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return new Set();
  }
  const rows = await getDb()
    .selectDistinct({ wpPackageId: tourSchedules.wpPackageId })
    .from(tourSchedules)
    .where(
      and(
        eq(tourSchedules.status, "active"),
        gt(tourSchedules.bookingCutoffAt, sql`now()`),
        inArray(tourSchedules.wpPackageId, uniqueIds),
      ),
    );
  return new Set(rows.map((r) => r.wpPackageId));
}
