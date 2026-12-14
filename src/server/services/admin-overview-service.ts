import "server-only";
import { desc, eq } from "drizzle-orm";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { auditLogs, partnerTiers, tourSchedules, users } from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { requireAdminActor } from "@/server/services/auth-service";

export interface AdminAuditEntryDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorEmail: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminOverviewDto {
  totalSchedules: number;
  activeSchedules: number;
  totalActiveCapacity: number;
  totalActiveReserved: number;
  activePartnerTiers: number;
  recentAuditEntries: AdminAuditEntryDto[];
}

export async function getAdminOverviewStats(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<AdminOverviewDto> {
  assertAdmin(actor);

  const [schedules, tiers, audits] = await Promise.all([
    db.select().from(tourSchedules),
    db.select().from(partnerTiers),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        actorEmail: users.email,
        reason: auditLogs.reason,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8),
  ]);

  const activeScheduleRows = schedules.filter((s) => s.status === "active");
  const totalActiveCapacity = activeScheduleRows.reduce((sum, s) => sum + s.capacity, 0);
  const totalActiveReserved = activeScheduleRows.reduce((sum, s) => sum + s.reservedSlots, 0);

  return {
    totalSchedules: schedules.length,
    activeSchedules: activeScheduleRows.length,
    totalActiveCapacity,
    totalActiveReserved,
    activePartnerTiers: tiers.filter((t) => t.isActive).length,
    recentAuditEntries: audits.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      actorEmail: a.actorEmail ?? null,
      reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function getAdminOverviewForCurrentRequest(): Promise<AdminOverviewDto> {
  const actor = await requireAdminActor();
  if (!process.env.DATABASE_URL) {
    return {
      totalSchedules: 0,
      activeSchedules: 0,
      totalActiveCapacity: 0,
      totalActiveReserved: 0,
      activePartnerTiers: 0,
      recentAuditEntries: [],
    };
  }
  return getAdminOverviewStats(getDb(), actor);
}
