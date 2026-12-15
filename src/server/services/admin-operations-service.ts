import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { listPublishedPackages } from "@/server/cms/wordpress-client";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  bookingParticipants,
  bookings,
  CAPACITY_HOLDING_STATUSES,
  partnerAgencies,
  payments,
  refunds,
  tourSchedules,
  users,
  type BookingChannel,
  type BookingStatus,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import {
  adminAuditLogFiltersSchema,
  adminBookingFiltersSchema,
  adminCancelBookingSchema,
  adminRecordRefundSchema,
} from "@/server/domain/admin-operations-schemas";
import { DomainError } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";
import { getCurrentSessionUser, requireAdminActor } from "@/server/services/auth-service";
import { cancelBooking } from "@/server/services/booking-service";
import {
  findScheduleCapacityDrift,
  type ScheduleCapacityDrift,
} from "@/server/services/capacity-service";

const uuidSchema = z.uuid();

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export function formatChannelOriginLabel(channel: BookingChannel): string {
  if (channel === "b2b_partner") return "B2B Partner";
  if (channel === "b2c_registered") return "B2C Registered";
  return "B2C Guest";
}

/* ------------------------------------------------------------------ */
/* 1. Unified Booking Management & Manual Cancellation (FR-18, B-04)   */
/* ------------------------------------------------------------------ */

export interface AdminUnifiedBookingDto {
  id: string;
  bookingReference: string;
  bookingChannel: BookingChannel;
  channelOriginLabel: string;
  status: BookingStatus;
  scheduleId: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  adultCount: number;
  childCount: number;
  totalAmount: number;
  totalPublicAmount: number;
  currency: string;
  agencyId: string | null;
  agencyName: string | null;
  agencyCode: string | null;
  agencyBookingRef: string | null;
  pricingTierSnapshot: string | null;
  settledPaymentId: string | null;
  settledPaymentInvoice: string | null;
  settledPaymentAmount: number;
  refundedAmount: number;
  remainingRefundableAmount: number;
  canCancel: boolean;
  createdAt: string;
}

export interface AdminUnifiedBookingsWorkspaceDto {
  bookings: AdminUnifiedBookingDto[];
  agencies: Array<{ id: string; companyName: string; agencyCode: string }>;
}

export async function listAdminBookings(
  db: Db,
  actor: SessionUser | null | undefined,
  rawFilters?: unknown,
): Promise<AdminUnifiedBookingsWorkspaceDto> {
  assertAdmin(actor);
  const filters = adminBookingFiltersSchema.parse(rawFilters ?? {});

  const predicates: SQL[] = [];
  if (filters.channel === "b2c") {
    predicates.push(inArray(bookings.bookingChannel, ["b2c_guest", "b2c_registered"]));
  } else if (filters.channel !== "all") {
    predicates.push(eq(bookings.bookingChannel, filters.channel));
  }

  if (filters.status !== "all") {
    predicates.push(eq(bookings.status, filters.status));
  }

  if (filters.agencyId) {
    predicates.push(eq(bookings.partnerAgencyId, filters.agencyId));
  }

  if (filters.departureFrom) {
    predicates.push(gte(tourSchedules.departureDate, filters.departureFrom));
  }

  if (filters.departureTo) {
    predicates.push(lte(tourSchedules.departureDate, filters.departureTo));
  }

  if (filters.search && filters.search.length > 0) {
    const pattern = `%${filters.search}%`;
    predicates.push(
      or(
        sql`${bookings.bookingReference} ILIKE ${pattern}`,
        sql`${bookings.contactName} ILIKE ${pattern}`,
        sql`${bookings.contactEmail} ILIKE ${pattern}`,
        sql`${bookings.packageTitleSnapshot} ILIKE ${pattern}`,
      )!,
    );
  }

  const whereClause = predicates.length > 0 ? and(...predicates) : undefined;

  const [bookingRows, agencyRows] = await Promise.all([
    db
      .select({
        booking: bookings,
        departureDate: tourSchedules.departureDate,
        returnDate: tourSchedules.returnDate,
        agencyName: partnerAgencies.companyName,
        agencyCode: partnerAgencies.agencyCode,
      })
      .from(bookings)
      .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
      .leftJoin(partnerAgencies, eq(partnerAgencies.id, bookings.partnerAgencyId))
      .where(whereClause)
      .orderBy(desc(bookings.createdAt))
      .limit(250),
    db
      .select({
        id: partnerAgencies.id,
        companyName: partnerAgencies.companyName,
        agencyCode: partnerAgencies.agencyCode,
      })
      .from(partnerAgencies)
      .orderBy(asc(partnerAgencies.companyName)),
  ]);

  const bookingIds = bookingRows.map((r) => r.booking.id);
  const settledPaymentsByBooking = new Map<
    string,
    { id: string; invoiceNumber: string; amount: number }
  >();
  const refundedByPayment = new Map<string, number>();

  if (bookingIds.length > 0) {
    const settledPayments = await db
      .select({
        id: payments.id,
        bookingId: payments.bookingId,
        invoiceNumber: payments.invoiceNumber,
        amount: payments.amount,
      })
      .from(payments)
      .where(
        and(
          inArray(payments.bookingId, bookingIds),
          inArray(payments.status, ["paid", "refunded"]),
        ),
      )
      .orderBy(desc(payments.createdAt));

    const settledIds: string[] = [];
    for (const p of settledPayments) {
      if (!settledPaymentsByBooking.has(p.bookingId)) {
        settledPaymentsByBooking.set(p.bookingId, {
          id: p.id,
          invoiceNumber: p.invoiceNumber,
          amount: p.amount,
        });
        settledIds.push(p.id);
      }
    }

    if (settledIds.length > 0) {
      const refundRows = await db
        .select({
          paymentId: refunds.paymentId,
          amount: refunds.amount,
        })
        .from(refunds)
        .where(and(inArray(refunds.paymentId, settledIds), ne(refunds.status, "failed")));

      for (const rf of refundRows) {
        refundedByPayment.set(rf.paymentId, (refundedByPayment.get(rf.paymentId) ?? 0) + rf.amount);
      }
    }
  }

  return {
    agencies: agencyRows,
    bookings: bookingRows.map((r) => {
      const settled = settledPaymentsByBooking.get(r.booking.id) ?? null;
      const refundedAmount = settled ? (refundedByPayment.get(settled.id) ?? 0) : 0;
      const settledAmount = settled?.amount ?? 0;

      return {
        id: r.booking.id,
        bookingReference: r.booking.bookingReference,
        bookingChannel: r.booking.bookingChannel,
        channelOriginLabel: formatChannelOriginLabel(r.booking.bookingChannel),
        status: r.booking.status,
        scheduleId: r.booking.scheduleId,
        packageTitle: r.booking.packageTitleSnapshot,
        departureDate: r.departureDate,
        returnDate: r.returnDate,
        contactName: r.booking.contactName,
        contactEmail: r.booking.contactEmail,
        contactPhone: r.booking.contactPhone,
        adultCount: r.booking.adultCount,
        childCount: r.booking.childCount,
        totalAmount: r.booking.totalAmount,
        totalPublicAmount: r.booking.totalPublicAmount,
        currency: r.booking.currency,
        agencyId: r.booking.partnerAgencyId,
        agencyName: r.agencyName ?? null,
        agencyCode: r.agencyCode ?? null,
        agencyBookingRef: r.booking.agencyBookingRef,
        pricingTierSnapshot: r.booking.pricingTierSnapshot,
        settledPaymentId: settled?.id ?? null,
        settledPaymentInvoice: settled?.invoiceNumber ?? null,
        settledPaymentAmount: settledAmount,
        refundedAmount,
        remainingRefundableAmount: Math.max(0, settledAmount - refundedAmount),
        canCancel: (CAPACITY_HOLDING_STATUSES as readonly string[]).includes(r.booking.status),
        createdAt: r.booking.createdAt.toISOString(),
      };
    }),
  };
}

/**
 * Manual admin cancellation (`POST /api/admin/bookings/[id]/cancel`, `DECISIONS.md` B-04).
 * Delegates to `cancelBooking` so `tour_schedules.reserved_slots` is released atomically
 * once; attempting to cancel an already cancelled or expired booking throws
 * `BOOKING_NOT_CANCELLABLE` (`409`).
 */
export async function cancelAdminBooking(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
  rawInput: unknown,
): Promise<{
  bookingId: string;
  previousStatus: BookingStatus;
  status: "cancelled";
  releasedSlots: number;
}> {
  const admin = assertAdmin(actor);
  const bookingId = uuidSchema.parse(rawBookingId);
  const input = adminCancelBookingSchema.parse(rawInput);

  const outcome = await cancelBooking(db, {
    bookingId,
    actorUserId: admin.id,
    reason: input.reason,
  });

  return {
    bookingId: outcome.bookingId,
    previousStatus: outcome.previousStatus,
    status: "cancelled",
    releasedSlots: outcome.releasedSlots,
  };
}

/* ------------------------------------------------------------------ */
/* 2. Combined B2C + B2B Participant Manifest & CSV Export (FR-18)     */
/* ------------------------------------------------------------------ */

export interface AdminManifestParticipantDto {
  participantId: string;
  fullName: string;
  participantType: "adult" | "child";
  identityNumber: string | null;
  specialRequests: string | null;
  bookingId: string;
  bookingReference: string;
  bookingStatus: "confirmed" | "completed";
  bookingChannel: BookingChannel;
  channelOriginLabel: string;
  partnerAgencyName: string | null;
  partnerAgencyCode: string | null;
  agencyBookingRef: string | null;
  leadContactName: string;
  leadContactPhone: string;
}

export interface AdminScheduleManifestDto {
  schedule: {
    id: string;
    wpPackageId: string;
    packageSlug: string;
    packageTitle: string;
    departureDate: string;
    returnDate: string;
    bookingCutoffAt: string;
    capacity: number;
    reservedSlots: number;
    status: string;
  };
  summary: {
    totalConfirmedPax: number;
    b2cPax: number;
    b2bPax: number;
    adultPax: number;
    childPax: number;
  };
  participants: AdminManifestParticipantDto[];
}

export async function getAdminScheduleManifest(
  db: Db,
  actor: SessionUser | null | undefined,
  rawScheduleId: string,
): Promise<AdminScheduleManifestDto> {
  assertAdmin(actor);
  const scheduleId = uuidSchema.parse(rawScheduleId);

  const [schedule] = await db
    .select()
    .from(tourSchedules)
    .where(eq(tourSchedules.id, scheduleId));
  if (!schedule) {
    throw new DomainError("SCHEDULE_NOT_FOUND", "Departure schedule not found");
  }

  const rows = await db
    .select({
      participant: bookingParticipants,
      booking: bookings,
      agencyName: partnerAgencies.companyName,
      agencyCode: partnerAgencies.agencyCode,
    })
    .from(bookingParticipants)
    .innerJoin(bookings, eq(bookings.id, bookingParticipants.bookingId))
    .leftJoin(partnerAgencies, eq(partnerAgencies.id, bookings.partnerAgencyId))
    .where(
      and(
        eq(bookings.scheduleId, schedule.id),
        inArray(bookings.status, ["confirmed", "completed"]),
      ),
    )
    .orderBy(
      asc(bookings.bookingChannel),
      asc(bookings.bookingReference),
      asc(bookingParticipants.createdAt),
    );

  let packageTitle = rows[0]?.booking.packageTitleSnapshot ?? "";
  if (!packageTitle) {
    const published = await listPublishedPackages("en");
    packageTitle =
      published.find((p) => p.id === schedule.wpPackageId)?.title ?? schedule.packageSlug;
  }

  let b2cPax = 0;
  let b2bPax = 0;
  let adultPax = 0;
  let childPax = 0;

  const participants: AdminManifestParticipantDto[] = rows.map((r) => {
    if (r.booking.bookingChannel === "b2b_partner") b2bPax += 1;
    else b2cPax += 1;

    if (r.participant.participantType === "adult") adultPax += 1;
    else childPax += 1;

    return {
      participantId: r.participant.id,
      fullName: r.participant.fullName,
      participantType: r.participant.participantType,
      identityNumber: r.participant.identityNumber,
      specialRequests: r.participant.specialRequests,
      bookingId: r.booking.id,
      bookingReference: r.booking.bookingReference,
      bookingStatus: r.booking.status as "confirmed" | "completed",
      bookingChannel: r.booking.bookingChannel,
      channelOriginLabel: formatChannelOriginLabel(r.booking.bookingChannel),
      partnerAgencyName: r.agencyName ?? null,
      partnerAgencyCode: r.agencyCode ?? null,
      agencyBookingRef: r.booking.agencyBookingRef,
      leadContactName: r.booking.contactName,
      leadContactPhone: r.booking.contactPhone,
    };
  });

  return {
    schedule: {
      id: schedule.id,
      wpPackageId: schedule.wpPackageId,
      packageSlug: schedule.packageSlug,
      packageTitle,
      departureDate: schedule.departureDate,
      returnDate: schedule.returnDate,
      bookingCutoffAt: schedule.bookingCutoffAt.toISOString(),
      capacity: schedule.capacity,
      reservedSlots: schedule.reservedSlots,
      status: schedule.status,
    },
    summary: {
      totalConfirmedPax: participants.length,
      b2cPax,
      b2bPax,
      adultPax,
      childPax,
    },
    participants,
  };
}

const PLAUSIBLE_PHONE_CELL = /^\+[0-9\s\-()]{6,25}$/;

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") return String(raw);

  let str = String(raw);
  const trimmed = str.trimStart();
  // Neutralize spreadsheet formula execution (OWASP CSV Injection) while preserving international `+62...` phone cells.
  if (
    /^[=@\t\r]/.test(trimmed) ||
    (/^[+-]/.test(trimmed) && !PLAUSIBLE_PHONE_CELL.test(trimmed))
  ) {
    str = `'${str}`;
  }

  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Formats an RFC 4180 CSV export of the combined B2C + B2B departure manifest. */
export function formatScheduleManifestCsv(manifest: AdminScheduleManifestDto): string {
  const header = [
    "No",
    "Booking Reference",
    "Booking Status",
    "Channel Origin",
    "Partner Agency",
    "Partner Agency Code",
    "Agency Booking Ref",
    "Participant Name",
    "Participant Type",
    "Identity Number",
    "Special Requests",
    "Lead Contact",
    "Lead Phone",
  ]
    .map(escapeCsvCell)
    .join(",");

  const lines = [header];
  manifest.participants.forEach((p, idx) => {
    lines.push(
      [
        idx + 1,
        p.bookingReference,
        p.bookingStatus,
        p.channelOriginLabel,
        p.partnerAgencyName ?? "Direct B2C",
        p.partnerAgencyCode ?? "",
        p.agencyBookingRef ?? "",
        p.fullName,
        p.participantType,
        p.identityNumber ?? "",
        p.specialRequests ?? "",
        p.leadContactName,
        p.leadContactPhone,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  });

  return `${lines.join("\r\n")}\r\n`;
}

/* ------------------------------------------------------------------ */
/* 3. Manual Refund Recording & Processing (DECISIONS.md A7)           */
/* ------------------------------------------------------------------ */

export interface AdminRefundEntryDto {
  id: string;
  paymentId: string;
  paymentInvoiceNumber: string;
  paymentMethod: string;
  paymentAmount: number;
  amount: number;
  currency: string;
  reason: string;
  status: "pending" | "processed" | "failed";
  processedByUserId: string | null;
  processedByEmail: string | null;
  processedAt: string | null;
  createdAt: string;
  bookingId: string;
  bookingReference: string;
  bookingChannel: BookingChannel;
  channelOriginLabel: string;
  agencyName: string | null;
  packageTitle: string;
}

export interface AdminRefundablePaymentOptionDto {
  paymentId: string;
  paymentInvoiceNumber: string;
  paymentMethod: string;
  paymentAmount: number;
  alreadyRefundedAmount: number;
  remainingRefundableAmount: number;
  currency: string;
  bookingId: string;
  bookingReference: string;
  channelOriginLabel: string;
  agencyName: string | null;
  contactName: string;
}

export async function listAdminRefundsWorkspace(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{
  refunds: AdminRefundEntryDto[];
  refundablePayments: AdminRefundablePaymentOptionDto[];
}> {
  assertAdmin(actor);

  const [refundRows, settledPaymentRows] = await Promise.all([
    db
      .select({
        refund: refunds,
        paymentInvoiceNumber: payments.invoiceNumber,
        paymentMethod: payments.paymentMethod,
        paymentAmount: payments.amount,
        booking: bookings,
        agencyName: partnerAgencies.companyName,
        processorEmail: users.email,
      })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .leftJoin(partnerAgencies, eq(partnerAgencies.id, bookings.partnerAgencyId))
      .leftJoin(users, eq(users.id, refunds.processedBy))
      .orderBy(desc(refunds.createdAt)),
    db
      .select({
        payment: payments,
        booking: bookings,
        agencyName: partnerAgencies.companyName,
      })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .leftJoin(partnerAgencies, eq(partnerAgencies.id, bookings.partnerAgencyId))
      .where(inArray(payments.status, ["paid", "refunded"]))
      .orderBy(desc(payments.createdAt))
      .limit(200),
  ]);

  const nonFailedSumByPayment = new Map<string, number>();
  for (const r of refundRows) {
    if (r.refund.status !== "failed") {
      nonFailedSumByPayment.set(
        r.refund.paymentId,
        (nonFailedSumByPayment.get(r.refund.paymentId) ?? 0) + r.refund.amount,
      );
    }
  }

  const refundablePayments: AdminRefundablePaymentOptionDto[] = [];
  for (const sp of settledPaymentRows) {
    const alreadyRefunded = nonFailedSumByPayment.get(sp.payment.id) ?? 0;
    const remaining = Math.max(0, sp.payment.amount - alreadyRefunded);
    if (remaining > 0) {
      refundablePayments.push({
        paymentId: sp.payment.id,
        paymentInvoiceNumber: sp.payment.invoiceNumber,
        paymentMethod: sp.payment.paymentMethod,
        paymentAmount: sp.payment.amount,
        alreadyRefundedAmount: alreadyRefunded,
        remainingRefundableAmount: remaining,
        currency: sp.booking.currency,
        bookingId: sp.booking.id,
        bookingReference: sp.booking.bookingReference,
        channelOriginLabel: formatChannelOriginLabel(sp.booking.bookingChannel),
        agencyName: sp.agencyName ?? null,
        contactName: sp.booking.contactName,
      });
    }
  }

  return {
    refunds: refundRows.map((r) => ({
      id: r.refund.id,
      paymentId: r.refund.paymentId,
      paymentInvoiceNumber: r.paymentInvoiceNumber,
      paymentMethod: r.paymentMethod,
      paymentAmount: r.paymentAmount,
      amount: r.refund.amount,
      currency: r.booking.currency,
      reason: r.refund.reason,
      status: r.refund.status as "pending" | "processed" | "failed",
      processedByUserId: r.refund.processedBy,
      processedByEmail: r.processorEmail ?? null,
      processedAt: r.refund.processedAt ? r.refund.processedAt.toISOString() : null,
      createdAt: r.refund.createdAt.toISOString(),
      bookingId: r.booking.id,
      bookingReference: r.booking.bookingReference,
      bookingChannel: r.booking.bookingChannel,
      channelOriginLabel: formatChannelOriginLabel(r.booking.bookingChannel),
      agencyName: r.agencyName ?? null,
      packageTitle: r.booking.packageTitleSnapshot,
    })),
    refundablePayments,
  };
}

/**
 * Records or processes a manual partial or full refund (`POST /api/admin/refunds`, `DECISIONS.md` A7).
 *
 * Guarantees:
 *   1. Restricted strictly to `ops_admin` / `super_admin`.
 *   2. Locks parent `payments` row `FOR UPDATE` and rejects unsettled payments (`PAYMENT_NOT_SETTLED`, `422`).
 *   3. Enforces `SUM(refunds.amount) <= payment.amount`; any overflow throws `REFUND_EXCEEDS_PAYMENT` (`422`).
 *   4. Persists `processed_by` + `processed_at` on `refunds` and writes an immutable `audit_logs` entry.
 */
export async function recordAdminManualRefund(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInput: unknown,
): Promise<{
  refundId: string;
  paymentId: string;
  amount: number;
  cumulativeRefundedAmount: number;
  remainingRefundableAmount: number;
  paymentStatus: "paid" | "refunded";
  processedBy: string;
  processedAt: string;
}> {
  const admin = assertAdmin(actor);
  const input = adminRecordRefundSchema.parse(rawInput);

  return db.transaction(async (tx) => {
    const lockedPayments = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .for("update");
    const payment = lockedPayments[0];
    if (!payment) {
      throw new DomainError("PAYMENT_NOT_FOUND", "Payment record not found");
    }

    if (payment.status !== "paid" && payment.status !== "refunded") {
      throw new DomainError(
        "PAYMENT_NOT_SETTLED",
        "Refunds can only be recorded against settled payments",
      );
    }

    const existingRefunds = await tx
      .select()
      .from(refunds)
      .where(eq(refunds.paymentId, payment.id))
      .for("update");

    let targetPendingRefund: typeof refunds.$inferSelect | null = null;
    if (input.refundId) {
      const found = existingRefunds.find((r) => r.id === input.refundId) ?? null;
      if (!found) {
        throw new DomainError("REFUND_NOT_FOUND", "Pending refund record not found");
      }
      if (found.status === "processed") {
        throw new DomainError(
          "REFUND_ALREADY_PROCESSED",
          "This refund record has already been processed",
        );
      }
      targetPendingRefund = found;
    }

    const existingCommittedSum = existingRefunds
      .filter((r) => r.status !== "failed" && r.id !== targetPendingRefund?.id)
      .reduce((sum, r) => sum + r.amount, 0);

    const cumulativeRefunded = existingCommittedSum + input.amount;
    if (cumulativeRefunded > payment.amount) {
      throw new DomainError(
        "REFUND_EXCEEDS_PAYMENT",
        `Refund amount (${input.amount}) exceeds remaining refundable payment balance (${Math.max(0, payment.amount - existingCommittedSum)})`,
      );
    }

    let savedRefund: typeof refunds.$inferSelect;
    if (targetPendingRefund) {
      const [updated] = await tx
        .update(refunds)
        .set({
          amount: input.amount,
          reason: input.reason,
          status: "processed",
          processedBy: admin.id,
          processedAt: sql`now()`,
        })
        .where(eq(refunds.id, targetPendingRefund.id))
        .returning();
      if (!updated) throw new Error("Failed to update refund record");
      savedRefund = updated;
    } else {
      const [inserted] = await tx
        .insert(refunds)
        .values({
          paymentId: payment.id,
          amount: input.amount,
          reason: input.reason,
          status: "processed",
          processedBy: admin.id,
          processedAt: sql`now()`,
        })
        .returning();
      if (!inserted) throw new Error("Failed to insert refund record");
      savedRefund = inserted;
    }

    const nextPaymentStatus: "paid" | "refunded" =
      cumulativeRefunded === payment.amount ? "refunded" : "paid";
    if (payment.status !== nextPaymentStatus) {
      await tx
        .update(payments)
        .set({ status: nextPaymentStatus })
        .where(eq(payments.id, payment.id));
    }

    await tx.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "refund.recorded",
      entityType: "refund",
      entityId: savedRefund.id,
      beforeData: {
        paymentId: payment.id,
        paymentStatus: payment.status,
        previouslyRefundedAmount: existingCommittedSum,
      },
      afterData: {
        refundId: savedRefund.id,
        paymentId: payment.id,
        paymentStatus: nextPaymentStatus,
        refundAmount: savedRefund.amount,
        cumulativeRefundedAmount: cumulativeRefunded,
        processedBy: admin.id,
      },
      reason: input.reason,
    });

    return {
      refundId: savedRefund.id,
      paymentId: payment.id,
      amount: savedRefund.amount,
      cumulativeRefundedAmount: cumulativeRefunded,
      remainingRefundableAmount: Math.max(0, payment.amount - cumulativeRefunded),
      paymentStatus: nextPaymentStatus,
      processedBy: admin.id,
      processedAt: (savedRefund.processedAt ?? savedRefund.createdAt).toISOString(),
    };
  });
}

/* ------------------------------------------------------------------ */
/* 4. Capacity Drift Reconciliation & Audit-Log Viewer (R9, R13)       */
/* ------------------------------------------------------------------ */

export interface CapacityReconciliationReport {
  healthy: boolean;
  driftCount: number;
  drifts: ScheduleCapacityDrift[];
  checkedAt: string;
}

export async function reconcileScheduleCapacityDrift(
  db: Db,
  actorUserId: string | null = null,
): Promise<CapacityReconciliationReport> {
  const drifts = await findScheduleCapacityDrift(db);
  const checkedAt = new Date().toISOString();

  if (drifts.length === 0) {
    logger.info("capacity.reconciliation_ok", { driftCount: 0, checkedAt });
    return {
      healthy: true,
      driftCount: 0,
      drifts: [],
      checkedAt,
    };
  }

  // Emit structured error alert for monitoring/log drain (R9, Acceptance Criterion 4).
  logger.error("capacity.drift_detected", {
    driftCount: drifts.length,
    drifts,
    checkedAt,
  });

  await db.insert(auditLogs).values({
    actorUserId,
    action: "capacity.drift_detected",
    entityType: "tour_schedule",
    entityId: drifts[0]?.scheduleId ?? null,
    beforeData: null,
    afterData: { driftCount: drifts.length, drifts },
    reason: "Scheduled capacity reconciliation detected reserved_slots mismatch",
  });

  return {
    healthy: false,
    driftCount: drifts.length,
    drifts,
    checkedAt,
  };
}

function hasValidCronBearer(authorizationHeader: string | null): boolean {
  const expectedSecret = serverEnv().CRON_SECRET;
  if (!expectedSecret || !authorizationHeader) return false;
  const prefix = "Bearer ";
  if (!authorizationHeader.startsWith(prefix)) return false;
  const provided = authorizationHeader.slice(prefix.length).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export interface AdminDetailedAuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  beforeData: unknown;
  afterData: unknown;
  reason: string | null;
  createdAt: string;
}

export async function listAdminAuditLogs(
  db: Db,
  actor: SessionUser | null | undefined,
  rawFilters?: unknown,
): Promise<AdminDetailedAuditLogDto[]> {
  assertAdmin(actor);
  const filters = adminAuditLogFiltersSchema.parse(rawFilters ?? {});

  const predicates: SQL[] = [];
  if (filters.entityType && filters.entityType.length > 0 && filters.entityType !== "all") {
    predicates.push(eq(auditLogs.entityType, filters.entityType));
  }
  if (filters.actionSearch && filters.actionSearch.length > 0) {
    predicates.push(sql`${auditLogs.action} ILIKE ${`%${filters.actionSearch}%`}`);
  }

  const rows = await db
    .select({
      audit: auditLogs,
      actorEmail: users.email,
      actorRole: users.role,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(predicates.length > 0 ? and(...predicates) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(filters.limit);

  return rows.map((r) => ({
    id: r.audit.id,
    action: r.audit.action,
    entityType: r.audit.entityType,
    entityId: r.audit.entityId,
    actorUserId: r.audit.actorUserId,
    actorEmail: r.actorEmail ?? null,
    actorRole: r.actorRole ?? null,
    beforeData: r.audit.beforeData,
    afterData: r.audit.afterData,
    reason: r.audit.reason,
    createdAt: r.audit.createdAt.toISOString(),
  }));
}

/* Request-scoped wrappers for Server Components & Route Handlers */

export async function listAdminBookingsForCurrentRequest(rawFilters?: unknown) {
  const actor = await requireAdminActor();
  return listAdminBookings(requireConfiguredDb(), actor, rawFilters);
}

export async function cancelAdminBookingForCurrentRequest(bookingId: string, rawInput: unknown) {
  const actor = await requireAdminActor();
  return cancelAdminBooking(requireConfiguredDb(), actor, bookingId, rawInput);
}

export async function getAdminScheduleManifestForCurrentRequest(scheduleId: string) {
  const actor = await requireAdminActor();
  return getAdminScheduleManifest(requireConfiguredDb(), actor, scheduleId);
}

export async function listAdminRefundsWorkspaceForCurrentRequest() {
  const actor = await requireAdminActor();
  return listAdminRefundsWorkspace(requireConfiguredDb(), actor);
}

export async function recordAdminManualRefundForCurrentRequest(rawInput: unknown) {
  const actor = await requireAdminActor();
  return recordAdminManualRefund(requireConfiguredDb(), actor, rawInput);
}

export async function listAdminAuditLogsForCurrentRequest(rawFilters?: unknown) {
  const actor = await requireAdminActor();
  return listAdminAuditLogs(requireConfiguredDb(), actor, rawFilters);
}

export async function runCapacityReconciliationForCurrentRequest(
  authorizationHeader: string | null,
): Promise<CapacityReconciliationReport> {
  if (hasValidCronBearer(authorizationHeader)) {
    return reconcileScheduleCapacityDrift(requireConfiguredDb(), null);
  }
  const actor = await getCurrentSessionUser();
  const admin = assertAdmin(actor);
  return reconcileScheduleCapacityDrift(requireConfiguredDb(), admin.id);
}
