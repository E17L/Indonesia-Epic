import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  bookings,
  partnerTiers,
  payments,
  refunds,
  tourSchedules,
  users,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { requireAdminActor } from "@/server/services/auth-service";
import { findScheduleCapacityDrift } from "@/server/services/capacity-service";

export interface AdminAuditEntryDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorEmail: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminChannelMetricsDto {
  confirmedBookingsCount: number;
  confirmedPaxCount: number;
  settledRevenueAmount: number;
}

export interface AdminOverviewDto {
  totalSchedules: number;
  activeSchedules: number;
  totalActiveCapacity: number;
  totalActiveReserved: number;
  activePartnerTiers: number;
  currency: string;
  totalSettledRevenue: number;
  b2cMetrics: AdminChannelMetricsDto;
  b2bMetrics: AdminChannelMetricsDto;
  pendingBankTransfersCount: number;
  pendingBankTransfersAmount: number;
  pendingRefundsCount: number;
  pendingRefundsAmount: number;
  capacityDriftCount: number;
  recentAuditEntries: AdminAuditEntryDto[];
}

export async function getAdminOverviewStats(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<AdminOverviewDto> {
  assertAdmin(actor);

  const [
    schedules,
    tiers,
    confirmedBookingRows,
    pendingTransferRows,
    pendingRefundRows,
    driftRows,
    audits,
  ] = await Promise.all([
    db.select().from(tourSchedules),
    db.select().from(partnerTiers),
    db
      .select({
        bookingChannel: bookings.bookingChannel,
        adultCount: bookings.adultCount,
        childCount: bookings.childCount,
        totalAmount: bookings.totalAmount,
      })
      .from(bookings)
      .where(inArray(bookings.status, ["confirmed", "completed"])),
    db
      .select({ amount: payments.amount })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .where(eq(payments.paymentMethod, "bank_transfer_manual")),
    db.select({ status: refunds.status, amount: refunds.amount }).from(refunds),
    findScheduleCapacityDrift(db),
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

  // Re-query strict pending bank transfers (status='pending' on active pending_payment booking)
  const openBankTransfers = await db
    .select({ amount: payments.amount, paymentStatus: payments.status, bookingStatus: bookings.status })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(eq(payments.paymentMethod, "bank_transfer_manual"));

  void pendingTransferRows;

  const activeScheduleRows = schedules.filter((s) => s.status === "active");
  const totalActiveCapacity = activeScheduleRows.reduce((sum, s) => sum + s.capacity, 0);
  const totalActiveReserved = activeScheduleRows.reduce((sum, s) => sum + s.reservedSlots, 0);

  const b2cMetrics: AdminChannelMetricsDto = {
    confirmedBookingsCount: 0,
    confirmedPaxCount: 0,
    settledRevenueAmount: 0,
  };
  const b2bMetrics: AdminChannelMetricsDto = {
    confirmedBookingsCount: 0,
    confirmedPaxCount: 0,
    settledRevenueAmount: 0,
  };

  for (const row of confirmedBookingRows) {
    const pax = row.adultCount + row.childCount;
    if (row.bookingChannel === "b2b_partner") {
      b2bMetrics.confirmedBookingsCount += 1;
      b2bMetrics.confirmedPaxCount += pax;
      b2bMetrics.settledRevenueAmount += row.totalAmount;
    } else {
      b2cMetrics.confirmedBookingsCount += 1;
      b2cMetrics.confirmedPaxCount += pax;
      b2cMetrics.settledRevenueAmount += row.totalAmount;
    }
  }

  const openTransfersFiltered = openBankTransfers.filter(
    (p) => p.paymentStatus === "pending" && p.bookingStatus === "pending_payment",
  );
  const pendingRefundsFiltered = pendingRefundRows.filter((r) => r.status === "pending");

  return {
    totalSchedules: schedules.length,
    activeSchedules: activeScheduleRows.length,
    totalActiveCapacity,
    totalActiveReserved,
    activePartnerTiers: tiers.filter((t) => t.isActive).length,
    currency: "IDR",
    totalSettledRevenue: b2cMetrics.settledRevenueAmount + b2bMetrics.settledRevenueAmount,
    b2cMetrics,
    b2bMetrics,
    pendingBankTransfersCount: openTransfersFiltered.length,
    pendingBankTransfersAmount: openTransfersFiltered.reduce((sum, p) => sum + p.amount, 0),
    pendingRefundsCount: pendingRefundsFiltered.length,
    pendingRefundsAmount: pendingRefundsFiltered.reduce((sum, r) => sum + r.amount, 0),
    capacityDriftCount: driftRows.length,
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
      currency: "IDR",
      totalSettledRevenue: 0,
      b2cMetrics: { confirmedBookingsCount: 0, confirmedPaxCount: 0, settledRevenueAmount: 0 },
      b2bMetrics: { confirmedBookingsCount: 0, confirmedPaxCount: 0, settledRevenueAmount: 0 },
      pendingBankTransfersCount: 0,
      pendingBankTransfersAmount: 0,
      pendingRefundsCount: 0,
      pendingRefundsAmount: 0,
      capacityDriftCount: 0,
      recentAuditEntries: [],
    };
  }
  return getAdminOverviewStats(getDb(), actor);
}
