import "server-only";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "@/i18n/routing";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  agencyInvitations,
  bookingAccessTokens,
  bookings,
  bookingStatusHistory,
  emailOutbox,
  notificationLogs,
} from "@/server/db/schema";
import type { Db, DbOrTx } from "@/server/db/types";
import {
  renderBookingEmailTemplate,
  renderPartnerEmailTemplate,
  sendTransactionalEmail,
  verifyResendWebhookSignature,
  type BookingEmailPayload,
  type EmailTemplateName,
  type OutboxEmailPayload,
  type PartnerLifecycleEmailPayload,
} from "@/server/email/resend-client";
import { logger } from "@/server/observability/logger";
import {
  buildGuestMagicLinkUrl,
  computeMagicLinkExpiry,
  generateMagicLinkToken,
} from "@/server/security/magic-link";

const MAX_OUTBOX_ATTEMPTS = 5;

function toAppLocale(raw: string): AppLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(raw)
    ? (raw as AppLocale)
    : DEFAULT_LOCALE;
}

export async function enqueueTransactionalEmail(
  tx: DbOrTx,
  input: {
    bookingId: string | null;
    partnerAgencyId: string | null;
    recipientEmail: string;
    templateName: EmailTemplateName;
    locale?: AppLocale;
    payload: OutboxEmailPayload;
  },
): Promise<string> {
  const [inserted] = await tx
    .insert(emailOutbox)
    .values({
      bookingId: input.bookingId,
      partnerAgencyId: input.partnerAgencyId,
      recipientEmail: input.recipientEmail,
      templateName: input.templateName,
      locale: input.locale ?? DEFAULT_LOCALE,
      payload: input.payload,
      status: "pending",
      attempts: 0,
    })
    .returning({ id: emailOutbox.id });

  if (!inserted) throw new Error("Failed to enqueue email outbox record");
  return inserted.id;
}

export async function enqueueBookingEmail(
  tx: DbOrTx,
  input: {
    bookingId: string;
    partnerAgencyId: string | null;
    recipientEmail: string;
    templateName: EmailTemplateName;
    locale: AppLocale;
    payload: BookingEmailPayload;
  },
): Promise<string> {
  return enqueueTransactionalEmail(tx, input);
}

/**
 * Flushes due rows from `email_outbox`, audits Resend message IDs in `notification_logs`,
 * and transitions `confirmed` bookings to `completed` once `booking_confirmation` is sent
 * (`FR-17`, `DECISIONS.md` A6).
 */
export async function processPendingEmailOutbox(
  db: Db,
  limit = 20,
): Promise<{ sent: number; failed: number }> {
  const dueRows = await db
    .select()
    .from(emailOutbox)
    .where(
      and(
        inArray(emailOutbox.status, ["pending", "failed"]),
        lte(emailOutbox.nextAttemptAt, sql`now()`),
        sql`${emailOutbox.attempts} < ${MAX_OUTBOX_ATTEMPTS}`,
      ),
    )
    .orderBy(asc(emailOutbox.createdAt))
    .limit(limit);

  let sent = 0;
  let failed = 0;

  const env = serverEnv();
  const defaultOrigin = env.PUBLIC_SITE_ORIGIN ?? `http://${env.APP_PUBLIC_HOST}`;
  const defaultPartnerOrigin = `http://${env.APP_PARTNER_HOST}`;

  for (const row of dueRows) {
    const locale = toAppLocale(row.locale);
    const templateName = row.templateName as EmailTemplateName;

    try {
      let rendered: { subject: string; html: string; text: string };

      if (
        templateName === "partner_application_received" ||
        templateName === "partner_status_updated" ||
        templateName === "partner_staff_invitation"
      ) {
        const partnerPayload = row.payload as PartnerLifecycleEmailPayload;
        let invitationUrl: string | undefined;

        if (templateName === "partner_staff_invitation" && partnerPayload.invitationId) {
          // Mint raw invite token at dispatch time only; store strictly SHA-256 hash in DB.
          const { rawToken, tokenHash } = generateMagicLinkToken();
          await db
            .update(agencyInvitations)
            .set({ tokenHash })
            .where(eq(agencyInvitations.id, partnerPayload.invitationId));
          const origin = (partnerPayload.partnerOrigin ?? defaultPartnerOrigin).replace(/\/$/, "");
          invitationUrl = `${origin}/partner/accept-invite/${encodeURIComponent(rawToken)}`;
        }

        rendered = renderPartnerEmailTemplate(templateName, partnerPayload, { invitationUrl });
      } else {
        const payload = row.payload as BookingEmailPayload;
        let magicLinkUrl: string | undefined;
        if (
          row.bookingId &&
          (templateName === "guest_magic_link" || payload.includeGuestMagicLink)
        ) {
          const { rawToken, tokenHash } = generateMagicLinkToken();
          const expiresAt = computeMagicLinkExpiry(
            payload.departureDate,
            env.MAGIC_LINK_TTL_DAYS_AFTER_DEPARTURE,
          );
          await db.insert(bookingAccessTokens).values({
            bookingId: row.bookingId,
            tokenHash,
            expiresAt,
          });
          magicLinkUrl = buildGuestMagicLinkUrl(
            payload.publicOrigin ?? defaultOrigin,
            locale,
            rawToken,
          );
        }

        rendered = renderBookingEmailTemplate(templateName, locale, payload, {
          magicLinkUrl,
        });
      }
      const { providerMessageId } = await sendTransactionalEmail({
        to: row.recipientEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      await db.transaction(async (tx) => {
        const [logRow] = await tx
          .insert(notificationLogs)
          .values({
            bookingId: row.bookingId,
            partnerAgencyId: row.partnerAgencyId,
            recipientEmail: row.recipientEmail,
            templateName: row.templateName,
            providerMessageId,
            status: "sent",
          })
          .returning({ id: notificationLogs.id });

        await tx
          .update(emailOutbox)
          .set({
            status: "sent",
            attempts: row.attempts + 1,
            lastError: null,
            notificationLogId: logRow?.id ?? null,
          })
          .where(eq(emailOutbox.id, row.id));

        // DECISIONS.md A6: `completed` = payment verified AND confirmation sent to buyer's email.
        if (row.templateName === "booking_confirmation" && row.bookingId) {
          const locked = await tx
            .select({ id: bookings.id, status: bookings.status })
            .from(bookings)
            .where(eq(bookings.id, row.bookingId))
            .for("update");
          const currentBooking = locked[0];
          if (currentBooking && currentBooking.status === "confirmed") {
            await tx
              .update(bookings)
              .set({ status: "completed" })
              .where(eq(bookings.id, currentBooking.id));

            await tx.insert(bookingStatusHistory).values({
              bookingId: currentBooking.id,
              oldStatus: "confirmed",
              newStatus: "completed",
              reason: "Confirmation and details sent to buyer email",
              changedBy: null,
            });
          }
        }
      });

      sent += 1;
    } catch (err) {
      failed += 1;
      const errMessage = err instanceof Error ? err.message : String(err);
      const backoffSeconds = Math.min(3600, 30 * 2 ** row.attempts);
      logger.error("email.outbox_send_failed", {
        outboxId: row.id,
        bookingId: row.bookingId,
        attempts: row.attempts + 1,
        err,
      });

      await db
        .update(emailOutbox)
        .set({
          status: "failed",
          attempts: row.attempts + 1,
          lastError: errMessage.slice(0, 1000),
          nextAttemptAt: sql`now() + make_interval(secs => ${backoffSeconds}::int)`,
        })
        .where(eq(emailOutbox.id, row.id));
    }
  }

  return { sent, failed };
}

const resendWebhookPayloadSchema = z.object({
  type: z.string(),
  data: z.object({
    email_id: z.string().min(1),
  }),
});

export type ResendWebhookOutcome =
  | { ok: true; status: 200; updated: boolean }
  | { ok: false; status: 400 | 401 | 503; code: string; message: string };

/**
 * Processes signed Resend delivery webhooks (`POST /api/webhooks/resend`, `FR-17`)
 * to update `notification_logs.status` (`delivered` / `bounced` / `failed`).
 */
export async function processResendDeliveryWebhook(
  db: Db,
  input: {
    rawBody: string;
    svixId: string | null;
    svixTimestamp: string | null;
    svixSignature: string | null;
  },
): Promise<ResendWebhookOutcome> {
  const secret = serverEnv().RESEND_WEBHOOK_SECRET;
  if (!secret) {
    return {
      ok: false,
      status: 503,
      code: "WEBHOOK_NOT_CONFIGURED",
      message: "Resend webhook secret is not configured",
    };
  }

  const valid = verifyResendWebhookSignature({
    webhookSecret: secret,
    rawBody: input.rawBody,
    svixId: input.svixId,
    svixTimestamp: input.svixTimestamp,
    svixSignature: input.svixSignature,
  });

  if (!valid) {
    logger.warn("email.resend_webhook_rejected");
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED_WEBHOOK",
      message: "Invalid Resend webhook signature",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(input.rawBody);
  } catch {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Webhook body must be valid JSON",
    };
  }

  const event = resendWebhookPayloadSchema.parse(parsedJson);
  const mappedStatus =
    event.type === "email.delivered"
      ? "delivered"
      : event.type === "email.bounced"
        ? "bounced"
        : event.type === "email.failed" || event.type === "email.complained"
          ? "failed"
          : null;

  if (!mappedStatus) {
    return { ok: true, status: 200, updated: false };
  }

  const updated = await db
    .update(notificationLogs)
    .set({ status: mappedStatus })
    .where(eq(notificationLogs.providerMessageId, event.data.email_id))
    .returning({ id: notificationLogs.id });

  return { ok: true, status: 200, updated: updated.length > 0 };
}

export async function processResendDeliveryWebhookForCurrentRequest(input: {
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
}): Promise<ResendWebhookOutcome> {
  if (!process.env.DATABASE_URL) {
    return {
      ok: false,
      status: 503,
      code: "DATABASE_NOT_CONFIGURED",
      message: "Database connection is not configured",
    };
  }
  return processResendDeliveryWebhook(getDb(), input);
}
