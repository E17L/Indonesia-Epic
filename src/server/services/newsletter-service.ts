import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "@/i18n/routing";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { rowsOf, type Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { syncContactToMailingList } from "@/server/email/resend-client";
import { logger } from "@/server/observability/logger";
import { assertRateLimit } from "@/server/security/rate-limiter";
import { assertValidTurnstileToken } from "@/server/security/turnstile";

export const newsletterSubscribeSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(255)),
    locale: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
    source: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .regex(/^[a-z0-9_-]+$/i, "Invalid newsletter source")
      .default("storefront_home"),
    /** Optional honeypot field — bots that populate it are silently accepted without persisting. */
    companyWebsite: z.string().max(100).optional(),
    turnstileToken: z.string().trim().max(4096).optional().nullable(),
  })
  .strict();

export type NewsletterSubscribeInput = z.input<typeof newsletterSubscribeSchema>;

export interface NewsletterSubscribeResult {
  subscribed: true;
  alreadySubscribed: boolean;
  syncedProvider: "resend" | "webhook" | "database" | "dev_dry_run" | "none";
}

/**
 * Persists a newsletter subscriber idempotently in PostgreSQL (when configured)
 * and syncs the contact to the configured mailing list provider (Resend Audience
 * and/or webhook).
 */
export async function subscribeToNewsletter(
  db: Db | null,
  rawInput: unknown,
  context: { clientIp: string },
): Promise<NewsletterSubscribeResult> {
  const env = serverEnv();

  await assertRateLimit({
    namespace: "newsletter-subscribe-ip",
    identifier: context.clientIp,
    limit: env.NEWSLETTER_RATE_LIMIT_PER_MINUTE,
    windowSeconds: 60,
  });

  const input = newsletterSubscribeSchema.parse(rawInput);

  if (input.companyWebsite && input.companyWebsite.trim().length > 0) {
    logger.info("newsletter.honeypot_triggered", { source: input.source });
    return { subscribed: true, alreadySubscribed: false, syncedProvider: "none" };
  }

  await assertValidTurnstileToken(input.turnstileToken, context.clientIp);

  let providerContactId: string | null = null;
  let externalProvider: "resend" | "webhook" | "none" = "none";

  try {
    const synced = await syncContactToMailingList({
      email: input.email,
      locale: input.locale,
      source: input.source,
    });
    providerContactId = synced.contactId;
    externalProvider = synced.provider;
  } catch (err) {
    logger.error("newsletter.mailing_list_sync_failed", {
      source: input.source,
      locale: input.locale,
      err,
    });
    throw new DomainError(
      "MAILING_LIST_ERROR",
      "Unable to sync your email to the mailing list right now. Please try again shortly.",
    );
  }

  let alreadySubscribed = false;

  if (db) {
    const result = await db.execute(sql`
      INSERT INTO newsletter_subscribers (
        email,
        locale,
        source,
        status,
        provider_contact_id,
        subscribed_at,
        unsubscribed_at,
        updated_at
      )
      VALUES (
        ${input.email},
        ${input.locale},
        ${input.source},
        'subscribed',
        ${providerContactId},
        now(),
        NULL,
        now()
      )
      ON CONFLICT ((lower(email))) DO UPDATE
        SET locale = EXCLUDED.locale,
            source = EXCLUDED.source,
            status = 'subscribed',
            provider_contact_id = COALESCE(
              EXCLUDED.provider_contact_id,
              newsletter_subscribers.provider_contact_id
            ),
            unsubscribed_at = NULL,
            updated_at = now()
      RETURNING id, (xmax <> 0) AS already_existed
    `);

    const row = rowsOf<{ id: string; already_existed: boolean }>(result)[0];
    alreadySubscribed = Boolean(row?.already_existed);

    logger.info("newsletter.subscribed", {
      subscriberId: row?.id,
      locale: input.locale,
      source: input.source,
      alreadySubscribed,
      externalProvider,
    });

    return {
      subscribed: true,
      alreadySubscribed,
      syncedProvider: externalProvider !== "none" ? externalProvider : "database",
    };
  }

  if (externalProvider !== "none") {
    logger.info("newsletter.subscribed_external_only", {
      locale: input.locale,
      source: input.source,
      externalProvider,
    });
    return { subscribed: true, alreadySubscribed: false, syncedProvider: externalProvider };
  }

  if (process.env.NODE_ENV !== "production") {
    logger.info("newsletter.dev_dry_run", {
      locale: input.locale,
      source: input.source,
    });
    return { subscribed: true, alreadySubscribed: false, syncedProvider: "dev_dry_run" };
  }

  throw new DomainError(
    "MAILING_LIST_NOT_CONFIGURED",
    "Newsletter mailing list is not configured on this environment.",
  );
}

export async function subscribeToNewsletterForCurrentRequest(
  rawInput: unknown,
  context: { clientIp: string },
): Promise<NewsletterSubscribeResult> {
  const db = process.env.DATABASE_URL ? getDb() : null;
  return subscribeToNewsletter(db, rawInput, context);
}
