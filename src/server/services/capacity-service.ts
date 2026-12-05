import { and, eq, gt, sql } from "drizzle-orm";
import { tourSchedules } from "@/server/db/schema";
import { rowsOf, type Db, type DbOrTx } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";

export interface ReservedScheduleSnapshot {
  id: string;
  wpPackageId: string;
  publicPriceAdult: number;
  publicPriceChild: number;
  currency: string;
  capacity: number;
  reservedSlots: number;
}

/**
 * Atomically reserves `pax` seats from the shared B2C+B2B pool (`DATABASE.md` §7.1).
 * Uses a single conditional `UPDATE ... RETURNING` statement — never `SELECT` then `UPDATE`.
 */
export async function reserveCapacity(
  tx: DbOrTx,
  input: { scheduleId: string; pax: number },
): Promise<ReservedScheduleSnapshot> {
  if (!Number.isInteger(input.pax) || input.pax <= 0) {
    throw new DomainError("VALIDATION_FAILED", "pax must be a positive integer");
  }

  const [schedule] = await tx
    .update(tourSchedules)
    .set({ reservedSlots: sql`${tourSchedules.reservedSlots} + ${input.pax}` })
    .where(
      and(
        eq(tourSchedules.id, input.scheduleId),
        eq(tourSchedules.status, "active"),
        gt(tourSchedules.bookingCutoffAt, sql`now()`),
        sql`${tourSchedules.reservedSlots} + ${input.pax} <= ${tourSchedules.capacity}`,
      ),
    )
    .returning({
      id: tourSchedules.id,
      wpPackageId: tourSchedules.wpPackageId,
      publicPriceAdult: tourSchedules.publicPriceAdult,
      publicPriceChild: tourSchedules.publicPriceChild,
      currency: tourSchedules.currency,
      capacity: tourSchedules.capacity,
      reservedSlots: tourSchedules.reservedSlots,
    });

  if (!schedule) {
    throw new DomainError("CAPACITY_EXCEEDED_OR_UNAVAILABLE");
  }
  return schedule;
}

/**
 * Atomically releases `pax` seats back to `tour_schedules.reserved_slots`
 * using a conditional `UPDATE` that prevents negative slot counts.
 */
export async function releaseCapacity(
  tx: DbOrTx,
  input: { scheduleId: string; pax: number; context?: Record<string, unknown> },
): Promise<{ scheduleId: string; reservedSlots: number }> {
  if (!Number.isInteger(input.pax) || input.pax <= 0) {
    throw new DomainError("VALIDATION_FAILED", "pax must be a positive integer");
  }

  const [updated] = await tx
    .update(tourSchedules)
    .set({ reservedSlots: sql`${tourSchedules.reservedSlots} - ${input.pax}` })
    .where(and(eq(tourSchedules.id, input.scheduleId), sql`${tourSchedules.reservedSlots} >= ${input.pax}`))
    .returning({
      scheduleId: tourSchedules.id,
      reservedSlots: tourSchedules.reservedSlots,
    });

  if (!updated) {
    throw new DomainError("CAPACITY_DRIFT_DETECTED", "Reserved slots lower than seats to release", input.context);
  }
  return updated;
}

export interface ScheduleCapacityDrift {
  scheduleId: string;
  reservedSlots: number;
  expectedReservedSlots: number;
}

/** Queries `v_schedule_capacity_drift` (R9) to detect any slot count mismatch. */
export async function findScheduleCapacityDrift(db: Db): Promise<ScheduleCapacityDrift[]> {
  const result = await db.execute(
    sql`SELECT schedule_id, reserved_slots, expected_reserved_slots FROM v_schedule_capacity_drift`,
  );
  return rowsOf<{ schedule_id: string; reserved_slots: number; expected_reserved_slots: number }>(result).map((r) => ({
    scheduleId: r.schedule_id,
    reservedSlots: Number(r.reserved_slots),
    expectedReservedSlots: Number(r.expected_reserved_slots),
  }));
}
