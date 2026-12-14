import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "@/i18n/routing";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  bookings,
  bookingStatusHistory,
  partnerAgencies,
  payments,
  paymentWebhookEvents,
  refunds,
  tourSchedules,
  users,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";
import { verifyDokuWebhookSignature } from "@/server/payments/doku-signature";
import {
  enqueueBookingEmail,
  processPendingEmailOutbox,
} from "@/server/services/email-outbox-service";

const WEBHOOK_REQUEST_TARGET = "/api/webhooks/doku";

export const dokuWebhookPayloadSchema = z.object({
  event_id: z.string().trim().min(1).max(255).optional(),
  locale: z.enum(SUPPORTED_LOCALES).optional(),
  order: z.object({
    invoice_number: z.string().trim().min(1).max(100),
    amount: z.coerce.number().positive(),
  }),
  transaction: z.object({
    status: z.enum(["SUCCESS", "FAILED", "EXPIRED"]),
    original_request_id: z.string().trim().max(255).optional(),
    date: z.string().optional(),
  }),
});

export type DokuWebhookOutcome =
  | {
      ok: true;
      status: 200;
      body: {
        received: true;
        duplicate: boolean;
        resolution?: "confirmed" | "re_reserved" | "refund_queued" | "failed" | "noop";
      };
    }
  | { ok: false; status: 400 | 401 | 503; code: string; message: string };

/**
 * Resolves the buyer email recipient according to channel rules:
 * - B2C: `booking.contactEmail`
 * - B2B (`DECISIONS.md` B-09): booking agent's email or agency `contact_email` — NEVER end traveler!
 */
async function resolveBuyerNotificationEmail(
  tx: Parameters<Parameters<Db["transaction"]>[0]>[0],
  booking: typeof bookings.$inferSelect,
): Promise<string> {
  if (booking.bookingChannel !== "b2b_partner") {
    return booking.contactEmail;
  }

  if (booking.userId) {
    const [agent] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, booking.userId));
    if (agent?.email) return agent.email;
  }

  if (booking.partnerAgencyId) {
    const [agency] = await tx
      .select({ contactEmail: partnerAgencies.contactEmail })
      .from(partnerAgencies)
      .where(eq(partnerAgencies.id, booking.partnerAgencyId));
    if (agency?.contactEmail) return agency.contactEmail;
  }

  throw new Error("Unable to resolve B2B partner recipient email");
}

/**
 * Verifies DOKU signature, deduplicates `event_id` in `payment_webhook_events`,
 * commits payment & booking transitions atomically (including late-payment-after-expiry
 * handling per `ADR-06` / `R1`), and flushes the transactional email outbox (`FR-15`, `FR-17`).
 */
export async function processDokuWebhook(
  db: Db,
  input: {
    rawBody: string;
    clientIdHeader: string | null;
    requestIdHeader: string | null;
    requestTimestampHeader: string | null;
    signatureHeader: string | null;
    digestHeader?: string | null;
  },
): Promise<DokuWebhookOutcome> {
  const env = serverEnv();
  if (!env.DOKU_CLIENT_ID || !env.DOKU_SECRET_KEY) {
    return {
      ok: false,
      status: 503,
      code: "WEBHOOK_NOT_CONFIGURED",
      message: "DOKU webhook credentials are not configured",
    };
  }

  const verification = verifyDokuWebhookSignature({
    expectedClientId: env.DOKU_CLIENT_ID,
    secretKey: env.DOKU_SECRET_KEY,
    requestTarget: WEBHOOK_REQUEST_TARGET,
    rawBody: input.rawBody,
    clientIdHeader: input.clientIdHeader,
    requestIdHeader: input.requestIdHeader,
    requestTimestampHeader: input.requestTimestampHeader,
    signatureHeader: input.signatureHeader,
    digestHeader: input.digestHeader,
  });

  if (!verification.ok) {
    logger.warn("payment.doku_webhook_rejected", { reason: verification.reason });
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED_WEBHOOK",
      message: "Invalid or expired DOKU webhook signature",
    };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(input.rawBody);
  } catch {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Webhook body must be valid JSON",
    };
  }

  const payload = dokuWebhookPayloadSchema.parse(rawJson);
  const eventId = payload.event_id ?? verification.requestId;
  const locale: AppLocale = payload.locale ?? DEFAULT_LOCALE;

  const txResult = await db.transaction(async (tx) => {
    // 1. Atomic event_id deduplication (ADR-06 / R5)
    const insertedEvents = await tx
      .insert(paymentWebhookEvents)
      .values({
        eventId,
        eventType: `DOKU_${payload.transaction.status}`,
        payload: rawJson as Record<string, unknown>,
        processed: false,
      })
      .onConflictDoNothing({ target: paymentWebhookEvents.eventId })
      .returning({ id: paymentWebhookEvents.id });

    const webhookEvent = insertedEvents[0];
    if (!webhookEvent) {
      return { duplicate: true as const, queuedEmail: false, resolution: "noop" as const };
    }

    // 2. Lock matching payment record
    const paymentRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.invoiceNumber, payload.order.invoice_number))
      .for("update");
    const payment = paymentRows[0];
    if (!payment) {
      throw new DomainError("PAYMENT_NOT_FOUND", "Payment invoice not found");
    }

    await tx
      .update(paymentWebhookEvents)
      .set({ paymentId: payment.id })
      .where(eq(paymentWebhookEvents.id, webhookEvent.id));

    if (Math.round(payload.order.amount) !== Math.round(payment.amount)) {
      throw new DomainError(
        "PAYMENT_AMOUNT_MISMATCH",
        "Webhook amount does not match expected payment amount",
      );
    }

    // 3. Lock booking + load schedule dates
    const bookingRows = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, payment.bookingId))
      .for("update");
    const booking = bookingRows[0];
    if (!booking) {
      throw new DomainError("BOOKING_NOT_FOUND", "Parent booking not found");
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

    let resolution: "confirmed" | "re_reserved" | "refund_queued" | "failed" | "noop" = "noop";
    let queuedEmail = false;

    if (payload.transaction.status === "SUCCESS") {
      if (payment.status !== "paid") {
        await tx
          .update(payments)
          .set({
            status: "paid",
            paidAt: sql`now()`,
            providerReference:
              payload.transaction.original_request_id ?? payment.providerReference,
          })
          .where(eq(payments.id, payment.id));
      }

      const recipientEmail = await resolveBuyerNotificationEmail(tx, booking);
      const emailPayload = {
        bookingReference: booking.bookingReference,
        packageTitle: booking.packageTitleSnapshot,
        departureDate: schedule.departureDate,
        returnDate: schedule.returnDate,
        adultCount: booking.adultCount,
        childCount: booking.childCount,
        totalAmount: booking.totalAmount,
        currency: booking.currency,
        contactName: booking.contactName,
        includeGuestMagicLink: booking.bookingChannel === "b2c_guest",
      };

      if (booking.status === "pending_payment" || booking.status === "partially_paid") {
        await tx
          .update(bookings)
          .set({ status: "confirmed" })
          .where(eq(bookings.id, booking.id));

        await tx.insert(bookingStatusHistory).values({
          bookingId: booking.id,
          oldStatus: booking.status,
          newStatus: "confirmed",
          reason: "DOKU Webhook Verified",
          changedBy: null,
        });

        await enqueueBookingEmail(tx, {
          bookingId: booking.id,
          partnerAgencyId: booking.partnerAgencyId,
          recipientEmail,
          templateName: "booking_confirmation",
          locale,
          payload: emailPayload,
        });

        resolution = "confirmed";
        queuedEmail = true;
      } else if (booking.status === "expired") {
        // ADR-06 / R1: Late payment arrived after pg_cron released capacity.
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

        if (reReserved.length > 0) {
          await tx
            .update(bookings)
            .set({ status: "confirmed" })
            .where(eq(bookings.id, booking.id));

          await tx.insert(bookingStatusHistory).values({
            bookingId: booking.id,
            oldStatus: "expired",
            newStatus: "confirmed",
            reason: "Late DOKU payment verified — capacity re-reserved",
            changedBy: null,
          });

          await enqueueBookingEmail(tx, {
            bookingId: booking.id,
            partnerAgencyId: booking.partnerAgencyId,
            recipientEmail,
            templateName: "booking_confirmation",
            locale,
            payload: emailPayload,
          });

          resolution = "re_reserved";
          queuedEmail = true;
        } else {
          // Capacity is full or schedule inactive -> never overbook; queue manual admin refund.
          await tx.insert(refunds).values({
            paymentId: payment.id,
            amount: payment.amount,
            reason:
              "Late DOKU payment arrived after hold expiry and departure capacity is unavailable",
            status: "pending",
          });

          await tx.insert(auditLogs).values({
            actorUserId: null,
            action: "payment.late_expiry_refund_queued",
            entityType: "payment",
            entityId: payment.id,
            beforeData: { bookingStatus: "expired" },
            afterData: { refundStatus: "pending", amount: payment.amount },
            reason: "Schedule capacity unavailable for late payment re-reservation",
          });

          await enqueueBookingEmail(tx, {
            bookingId: booking.id,
            partnerAgencyId: booking.partnerAgencyId,
            recipientEmail,
            templateName: "late_payment_refund_pending",
            locale,
            payload: emailPayload,
          });

          resolution = "refund_queued";
          queuedEmail = true;
        }
      }
    } else if (payment.status === "pending") {
      const nextPaymentStatus =
        payload.transaction.status === "FAILED" ? "failed" : "expired";
      await tx
        .update(payments)
        .set({ status: nextPaymentStatus })
        .where(eq(payments.id, payment.id));
      resolution = "failed";
    }

    await tx
      .update(paymentWebhookEvents)
      .set({ processed: true })
      .where(eq(paymentWebhookEvents.id, webhookEvent.id));

    return { duplicate: false as const, queuedEmail, resolution };
  });

  if (txResult.queuedEmail) {
    // Best-effort immediate outbox dispatch; remains persisted in email_outbox if Resend errors.
    await processPendingEmailOutbox(db);
  }

  return {
    ok: true,
    status: 200,
    body: {
      received: true,
      duplicate: txResult.duplicate,
      resolution: txResult.resolution,
    },
  };
}

export async function processDokuWebhookForCurrentRequest(input: {
  rawBody: string;
  clientIdHeader: string | null;
  requestIdHeader: string | null;
  requestTimestampHeader: string | null;
  signatureHeader: string | null;
  digestHeader?: string | null;
}): Promise<DokuWebhookOutcome> {
  if (!process.env.DATABASE_URL) {
    return {
      ok: false,
      status: 503,
      code: "DATABASE_NOT_CONFIGURED",
      message: "Database connection is not configured",
    };
  }
  return processDokuWebhook(getDb(), input);
}
