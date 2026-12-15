import "server-only";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE } from "@/i18n/routing";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  b2bInvoices,
  bookings,
  bookingStatusHistory,
  partnerAgencies,
  partnerTiers,
  payments,
  tourSchedules,
  users,
  type BookingStatus,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { verifyAdminManualPaymentSchema } from "@/server/domain/partner-schemas";
import {
  formatCommercialInvoiceNumber,
  formatPaymentReceiptNumber,
} from "@/server/pdf/document-dtos";
import { requireAdminActor } from "@/server/services/auth-service";
import {
  enqueueBookingEmail,
  processPendingEmailOutbox,
} from "@/server/services/email-outbox-service";

const uuidSchema = z.uuid();

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export interface AdminManualPaymentDto {
  paymentId: string;
  paymentInvoiceNumber: string;
  paymentStatus: string;
  amount: number;
  currency: string;
  submittedBankReference: string | null;
  paidAt: string | null;
  createdAt: string;
  bookingId: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  bookingStatus: BookingStatus;
  holdExpiresAt: string | null;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  adultCount: number;
  childCount: number;
  agencyId: string;
  agencyCode: string;
  agencyName: string;
  agencyContactEmail: string;
  tierName: string;
  invoiceDocumentNumber: string;
  receiptDocumentNumber: string | null;
}

export interface AdminManualPaymentQueueDto {
  summary: {
    pendingCount: number;
    pendingAmount: number;
    verifiedCount: number;
    verifiedAmount: number;
    currency: string;
  };
  payments: AdminManualPaymentDto[];
}

export async function listAdminManualPayments(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<AdminManualPaymentQueueDto> {
  assertAdmin(actor);

  const rows = await db
    .select({
      payment: payments,
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      agency: partnerAgencies,
      tierName: partnerTiers.name,
    })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .innerJoin(partnerAgencies, eq(partnerAgencies.id, bookings.partnerAgencyId))
    .innerJoin(partnerTiers, eq(partnerTiers.id, partnerAgencies.tierId))
    .where(eq(payments.paymentMethod, "bank_transfer_manual"))
    .orderBy(desc(payments.createdAt));

  let pendingCount = 0;
  let pendingAmount = 0;
  let verifiedCount = 0;
  let verifiedAmount = 0;

  const list: AdminManualPaymentDto[] = rows.map((r) => {
    const isPaid = r.payment.status === "paid";
    const isPending = r.payment.status === "pending" && r.booking.status === "pending_payment";
    if (isPaid) {
      verifiedCount += 1;
      verifiedAmount += r.payment.amount;
    } else if (isPending) {
      pendingCount += 1;
      pendingAmount += r.payment.amount;
    }

    const paidDate = r.payment.paidAt ?? r.payment.updatedAt;
    return {
      paymentId: r.payment.id,
      paymentInvoiceNumber: r.payment.invoiceNumber,
      paymentStatus: r.payment.status,
      amount: r.payment.amount,
      currency: r.booking.currency,
      submittedBankReference: r.payment.providerReference,
      paidAt: r.payment.paidAt ? r.payment.paidAt.toISOString() : null,
      createdAt: r.payment.createdAt.toISOString(),
      bookingId: r.booking.id,
      bookingReference: r.booking.bookingReference,
      agencyBookingRef: r.booking.agencyBookingRef,
      bookingStatus: r.booking.status,
      holdExpiresAt: r.booking.expiresAt ? r.booking.expiresAt.toISOString() : null,
      packageTitle: r.booking.packageTitleSnapshot,
      departureDate: r.departureDate,
      returnDate: r.returnDate,
      adultCount: r.booking.adultCount,
      childCount: r.booking.childCount,
      agencyId: r.agency.id,
      agencyCode: r.agency.agencyCode,
      agencyName: r.agency.companyName,
      agencyContactEmail: r.agency.contactEmail,
      tierName: r.tierName,
      invoiceDocumentNumber: formatCommercialInvoiceNumber(
        r.booking.bookingReference,
        r.booking.id,
        r.booking.createdAt,
      ),
      receiptDocumentNumber: isPaid
        ? formatPaymentReceiptNumber(r.booking.bookingReference, r.payment.id, paidDate)
        : null,
    };
  });

  return {
    summary: {
      pendingCount,
      pendingAmount,
      verifiedCount,
      verifiedAmount,
      currency: "IDR",
    },
    payments: list,
  };
}

export interface VerifyManualBankTransferResult {
  alreadyVerified: boolean;
  paymentId: string;
  bookingId: string;
  bookingReference: string;
  paymentStatus: "paid";
  bookingStatus: BookingStatus;
  paidAt: string;
  settlementReference: string;
  receiptDocumentNumber: string;
}

/**
 * Operations & Finance Admin manual bank-transfer settlement confirmation
 * (`POST /api/admin/payments/[id]/verify-manual`, `DECISIONS.md` B-02, `FR-13`, `FR-15`).
 *
 * Guarantees:
 *   1. Restricted strictly to `ops_admin` / `super_admin`.
 *   2. Idempotent: repeating verification on an already-paid payment returns `200` with
 *      `alreadyVerified: true` without duplicating audit logs, status history, or emails.
 *   3. Atomic transaction locks `payments` + `bookings`, records `audit_logs`, and queues
 *      partner-only confirmation emails (`DECISIONS.md` B-09 — never sent to end traveler).
 *   4. Flushing the email outbox transitions `confirmed → completed` (`DECISIONS.md` A6)
 *      and unlocks the Payment Receipt PDF (`RCP-YYYYMM-XXXXXX`).
 */
export async function verifyAdminManualBankTransfer(
  db: Db,
  actor: SessionUser | null | undefined,
  rawPaymentId: string,
  rawInput: unknown,
): Promise<VerifyManualBankTransferResult> {
  const admin = assertAdmin(actor);
  const paymentId = uuidSchema.parse(rawPaymentId);
  const input = verifyAdminManualPaymentSchema.parse(rawInput ?? {});

  const txOutcome = await db.transaction(async (tx) => {
    const lockedPayments = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");
    const payment = lockedPayments[0];
    if (!payment) {
      throw new DomainError("PAYMENT_NOT_FOUND", "Payment record not found");
    }

    if (payment.paymentMethod !== "bank_transfer_manual") {
      throw new DomainError(
        "PAYMENT_METHOD_NOT_ALLOWED",
        "Only manual bank-transfer payments may be settled manually; DOKU payments require signed webhooks",
      );
    }

    const lockedBookings = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, payment.bookingId))
      .for("update");
    const booking = lockedBookings[0];
    if (!booking) {
      throw new DomainError("BOOKING_NOT_FOUND", "Parent booking not found");
    }

    // Idempotent fast-path: already settled.
    if (
      payment.status === "paid" &&
      (booking.status === "confirmed" || booking.status === "completed")
    ) {
      const existingPaidAt = payment.paidAt ?? payment.updatedAt;
      return {
        alreadyVerified: true as const,
        queuedEmail: booking.status === "confirmed",
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        bookingStatus: booking.status,
        paidAt: existingPaidAt,
        settlementReference: payment.providerReference ?? payment.invoiceNumber,
      };
    }

    if (booking.status === "cancelled") {
      throw new DomainError(
        "BOOKING_NOT_PAYABLE",
        "Cancelled reservations cannot be marked paid",
      );
    }

    const [schedule] = await tx
      .select({
        id: tourSchedules.id,
        departureDate: tourSchedules.departureDate,
        returnDate: tourSchedules.returnDate,
      })
      .from(tourSchedules)
      .where(eq(tourSchedules.id, booking.scheduleId));
    if (!schedule) {
      throw new DomainError("SCHEDULE_NOT_FOUND", "Associated schedule not found");
    }

    // If bank wire arrived right after 24h expiry, atomically re-reserve capacity if still free.
    if (booking.status === "expired") {
      const pax = booking.adultCount + booking.childCount;
      const reReserved = await tx
        .update(tourSchedules)
        .set({ reservedSlots: sql`${tourSchedules.reservedSlots} + ${pax}` })
        .where(
          and(
            eq(tourSchedules.id, booking.scheduleId),
            eq(tourSchedules.status, "active"),
            sql`${tourSchedules.reservedSlots} + ${pax} <= ${tourSchedules.capacity}`,
          ),
        )
        .returning({ id: tourSchedules.id });

      if (reReserved.length === 0) {
        throw new DomainError(
          "CAPACITY_EXCEEDED_OR_UNAVAILABLE",
          "Reservation hold expired and departure capacity is no longer available",
        );
      }
    }

    const settlementReference =
      input.bankReference?.trim() || payment.providerReference || "ADMIN-MANUAL-VERIFIED";

    const [updatedPayment] = await tx
      .update(payments)
      .set({
        status: "paid",
        paidAt: sql`now()`,
        providerReference: settlementReference,
      })
      .where(eq(payments.id, payment.id))
      .returning({ paidAt: payments.paidAt, updatedAt: payments.updatedAt });

    await tx
      .update(b2bInvoices)
      .set({
        amountPaid: b2bInvoices.amountDue,
        status: "paid",
        settledAt: sql`now()`,
        verifiedBy: admin.id,
      })
      .where(and(eq(b2bInvoices.bookingId, booking.id), ne(b2bInvoices.status, "void")));

    const previousBookingStatus = booking.status;
    await tx
      .update(bookings)
      .set({ status: "confirmed" })
      .where(eq(bookings.id, booking.id));

    await tx.insert(bookingStatusHistory).values({
      bookingId: booking.id,
      oldStatus: previousBookingStatus,
      newStatus: "confirmed",
      reason: "Manual bank transfer verified by Operations/Finance",
      changedBy: admin.id,
    });

    await tx.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "payment.manual_bank_transfer_verified",
      entityType: "payment",
      entityId: payment.id,
      beforeData: {
        paymentStatus: payment.status,
        bookingStatus: previousBookingStatus,
        providerReference: payment.providerReference,
      },
      afterData: {
        paymentStatus: "paid",
        bookingStatus: "confirmed",
        providerReference: settlementReference,
        amount: payment.amount,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
      },
      reason: input.note?.trim() || "Manual bank transfer settlement verified",
    });

    // DECISIONS.md B-09: Route confirmation strictly to B2B partner (agent + agency finance), NEVER end traveler!
    const partnerRecipients = new Set<string>();
    let agencyName = booking.contactName;

    if (booking.userId) {
      const [booker] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, booking.userId));
      if (booker?.email) partnerRecipients.add(booker.email.toLowerCase());
    }

    if (booking.partnerAgencyId) {
      const [agency] = await tx
        .select({
          companyName: partnerAgencies.companyName,
          contactEmail: partnerAgencies.contactEmail,
        })
        .from(partnerAgencies)
        .where(eq(partnerAgencies.id, booking.partnerAgencyId));
      if (agency) {
        agencyName = agency.companyName;
        partnerRecipients.add(agency.contactEmail.toLowerCase());
      }
    }

    for (const recipientEmail of partnerRecipients) {
      await enqueueBookingEmail(tx, {
        bookingId: booking.id,
        partnerAgencyId: booking.partnerAgencyId,
        recipientEmail,
        templateName: "booking_confirmation",
        locale: DEFAULT_LOCALE,
        payload: {
          bookingReference: booking.bookingReference,
          packageTitle: booking.packageTitleSnapshot,
          departureDate: schedule.departureDate,
          returnDate: schedule.returnDate,
          adultCount: booking.adultCount,
          childCount: booking.childCount,
          totalAmount: booking.totalAmount,
          currency: booking.currency,
          contactName: agencyName,
          includeGuestMagicLink: false,
        },
      });
    }

    const paidAt = updatedPayment?.paidAt ?? updatedPayment?.updatedAt ?? new Date();
    return {
      alreadyVerified: false as const,
      queuedEmail: partnerRecipients.size > 0,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      bookingStatus: "confirmed" as BookingStatus,
      paidAt,
      settlementReference,
    };
  });

  if (txOutcome.queuedEmail) {
    await processPendingEmailOutbox(db);
  }

  const [finalBooking] = await db
    .select({ status: bookings.status })
    .from(bookings)
    .where(eq(bookings.id, txOutcome.bookingId));

  return {
    alreadyVerified: txOutcome.alreadyVerified,
    paymentId,
    bookingId: txOutcome.bookingId,
    bookingReference: txOutcome.bookingReference,
    paymentStatus: "paid",
    bookingStatus: finalBooking?.status ?? txOutcome.bookingStatus,
    paidAt: txOutcome.paidAt.toISOString(),
    settlementReference: txOutcome.settlementReference,
    receiptDocumentNumber: formatPaymentReceiptNumber(
      txOutcome.bookingReference,
      paymentId,
      txOutcome.paidAt,
    ),
  };
}

/* Request-scoped wrappers for Server Components & Route Handlers */

export async function listAdminManualPaymentsForCurrentRequest() {
  const actor = await requireAdminActor();
  return listAdminManualPayments(requireConfiguredDb(), actor);
}

export async function verifyAdminManualBankTransferForCurrentRequest(
  paymentId: string,
  rawInput: unknown,
) {
  const actor = await requireAdminActor();
  return verifyAdminManualBankTransfer(requireConfiguredDb(), actor, paymentId, rawInput);
}
