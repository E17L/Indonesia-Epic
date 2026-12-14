import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { listPublishedPackages, verifyPackagePublished } from "@/server/cms/wordpress-client";
import { getDb } from "@/server/db/client";
import { auditLogs, tourSchedules } from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import {
  createScheduleInputSchema,
  updateScheduleInputSchema,
} from "@/server/domain/admin-schemas";
import { DomainError } from "@/server/domain/errors";
import { requireAdminActor } from "@/server/services/auth-service";

export interface AdminPackageOptionDto {
  id: string;
  slug: string;
  title: string;
}

export interface AdminScheduleDto {
  id: string;
  wpPackageId: string;
  packageSlug: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  bookingCutoffAt: string;
  capacity: number;
  reservedSlots: number;
  availableSlots: number;
  isFull: boolean;
  publicPriceAdult: number;
  publicPriceChild: number;
  currency: string;
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
}

const uuidSchema = z.uuid();

function toScheduleDto(
  row: typeof tourSchedules.$inferSelect,
  titleByPkgId: Map<string, string>,
): AdminScheduleDto {
  const availableSlots = Math.max(0, row.capacity - row.reservedSlots);
  return {
    id: row.id,
    wpPackageId: row.wpPackageId,
    packageSlug: row.packageSlug,
    packageTitle: titleByPkgId.get(row.wpPackageId) ?? row.packageSlug,
    departureDate: row.departureDate,
    returnDate: row.returnDate,
    bookingCutoffAt: row.bookingCutoffAt.toISOString(),
    capacity: row.capacity,
    reservedSlots: row.reservedSlots,
    availableSlots,
    isFull: availableSlots === 0,
    publicPriceAdult: row.publicPriceAdult,
    publicPriceChild: row.publicPriceChild,
    currency: row.currency,
    status: row.status as "active" | "inactive",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function scheduleAuditSnapshot(row: typeof tourSchedules.$inferSelect) {
  return {
    wpPackageId: row.wpPackageId,
    packageSlug: row.packageSlug,
    departureDate: row.departureDate,
    returnDate: row.returnDate,
    bookingCutoffAt: row.bookingCutoffAt.toISOString(),
    capacity: row.capacity,
    reservedSlots: row.reservedSlots,
    publicPriceAdult: row.publicPriceAdult,
    publicPriceChild: row.publicPriceChild,
    currency: row.currency,
    status: row.status,
  };
}

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export async function listAdminPackageOptions(
  actor: SessionUser | null | undefined,
): Promise<AdminPackageOptionDto[]> {
  assertAdmin(actor);
  const pkgs = await listPublishedPackages("en");
  return pkgs.map((p) => ({ id: p.id, slug: p.slug, title: p.title }));
}

export async function listAdminSchedules(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<AdminScheduleDto[]> {
  assertAdmin(actor);
  const [rows, pkgs] = await Promise.all([
    db
      .select()
      .from(tourSchedules)
      .orderBy(asc(tourSchedules.departureDate), desc(tourSchedules.createdAt)),
    listPublishedPackages("en"),
  ]);
  const titleMap = new Map(pkgs.map((p) => [p.id, p.title]));
  return rows.map((r) => toScheduleDto(r, titleMap));
}

export async function createAdminSchedule(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInput: unknown,
): Promise<AdminScheduleDto> {
  const admin = assertAdmin(actor);
  const input = createScheduleInputSchema.parse(rawInput);

  const publishedPkg = await verifyPackagePublished(input.wpPackageId);
  if (!publishedPkg) {
    throw new DomainError(
      "PACKAGE_NOT_PUBLISHED",
      "Tour package is not published in WordPress",
      { wpPackageId: input.wpPackageId },
    );
  }

  const resolvedSlug = input.packageSlug ?? publishedPkg.slug;

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(tourSchedules)
      .values({
        wpPackageId: publishedPkg.id,
        packageSlug: resolvedSlug,
        departureDate: input.departureDate,
        returnDate: input.returnDate,
        bookingCutoffAt: input.bookingCutoffAt,
        capacity: input.capacity,
        publicPriceAdult: input.publicPriceAdult,
        publicPriceChild: input.publicPriceChild,
        currency: input.currency,
        status: input.status,
      })
      .returning();
    if (!row) throw new Error("Schedule insert returned no row");

    await tx.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "schedule.create",
      entityType: "tour_schedule",
      entityId: row.id,
      beforeData: null,
      afterData: scheduleAuditSnapshot(row),
      reason: input.reason ?? null,
    });

    return row;
  });

  return toScheduleDto(created, new Map([[publishedPkg.id, publishedPkg.title]]));
}

export async function updateAdminSchedule(
  db: Db,
  actor: SessionUser | null | undefined,
  rawScheduleId: string,
  rawPatch: unknown,
): Promise<AdminScheduleDto> {
  const admin = assertAdmin(actor);
  const scheduleId = uuidSchema.parse(rawScheduleId);
  const patch = updateScheduleInputSchema.parse(rawPatch);

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(tourSchedules)
      .where(eq(tourSchedules.id, scheduleId))
      .for("update");
    const existing = rows[0];
    if (!existing) {
      throw new DomainError("SCHEDULE_NOT_FOUND", "Tour schedule not found");
    }

    const nextCapacity = patch.capacity ?? existing.capacity;
    if (nextCapacity < existing.reservedSlots) {
      throw new DomainError(
        "CAPACITY_BELOW_RESERVED",
        `Capacity (${nextCapacity}) cannot be set below reserved slots (${existing.reservedSlots})`,
        { capacity: nextCapacity, reservedSlots: existing.reservedSlots },
      );
    }

    const nextDeparture = patch.departureDate ?? existing.departureDate;
    const nextReturn = patch.returnDate ?? existing.returnDate;
    if (nextReturn < nextDeparture) {
      throw new DomainError(
        "VALIDATION_FAILED",
        "returnDate must be on or after departureDate",
      );
    }

    if (patch.status === "active" && existing.status !== "active") {
      const published = await verifyPackagePublished(existing.wpPackageId);
      if (!published) {
        throw new DomainError(
          "PACKAGE_NOT_PUBLISHED",
          "Cannot activate a schedule whose WordPress package is not published",
        );
      }
    }

    const [row] = await tx
      .update(tourSchedules)
      .set({
        departureDate: nextDeparture,
        returnDate: nextReturn,
        bookingCutoffAt: patch.bookingCutoffAt ?? existing.bookingCutoffAt,
        capacity: nextCapacity,
        publicPriceAdult: patch.publicPriceAdult ?? existing.publicPriceAdult,
        publicPriceChild: patch.publicPriceChild ?? existing.publicPriceChild,
        status: patch.status ?? existing.status,
      })
      .where(eq(tourSchedules.id, existing.id))
      .returning();
    if (!row) throw new Error("Schedule update returned no row");

    await tx.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "schedule.update",
      entityType: "tour_schedule",
      entityId: row.id,
      beforeData: scheduleAuditSnapshot(existing),
      afterData: scheduleAuditSnapshot(row),
      reason: patch.reason ?? null,
    });

    return row;
  });

  const pkgs = await listPublishedPackages("en");
  const titleMap = new Map(pkgs.map((p) => [p.id, p.title]));
  return toScheduleDto(updated, titleMap);
}

/* Request-scoped convenience wrappers for Route Handlers & Server Components */

export async function getAdminSchedulesWorkspaceForCurrentRequest(): Promise<{
  schedules: AdminScheduleDto[];
  packages: AdminPackageOptionDto[];
}> {
  const actor = await requireAdminActor();
  const packages = await listAdminPackageOptions(actor);
  if (!process.env.DATABASE_URL) {
    return { schedules: [], packages };
  }
  const schedules = await listAdminSchedules(getDb(), actor);
  return { schedules, packages };
}

export async function createAdminScheduleForCurrentRequest(rawInput: unknown): Promise<AdminScheduleDto> {
  const actor = await requireAdminActor();
  return createAdminSchedule(requireConfiguredDb(), actor, rawInput);
}

export async function updateAdminScheduleForCurrentRequest(
  scheduleId: string,
  rawPatch: unknown,
): Promise<AdminScheduleDto> {
  const actor = await requireAdminActor();
  return updateAdminSchedule(requireConfiguredDb(), actor, scheduleId, rawPatch);
}
