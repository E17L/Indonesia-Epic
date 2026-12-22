import "server-only";
import { z } from "zod";

const bool = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const int = (fallback: number) => z.coerce.number().int().nonnegative().default(fallback);

const optionalNonEmpty = (min = 1) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().min(min).optional(),
  );

const optionalUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().url().optional(),
);

/**
 * Server-side configuration. Placeholder business values come from
 * docs/DECISIONS.md and are intentionally env-driven so they can change
 * without a code release.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: optionalUrl,
  WORDPRESS_GRAPHQL_URL: optionalUrl,
  WORDPRESS_ISR_REVALIDATE_SECONDS: int(3600),
  REVALIDATE_HMAC_SECRET: optionalNonEmpty(16),
  REVALIDATE_HMAC_SECRET_PREVIOUS: optionalNonEmpty(16),
  REVALIDATE_MAX_SKEW_SECONDS: int(300),
  CRON_SECRET: optionalNonEmpty(16),
  PII_ENCRYPTION_KEY_BASE64: optionalNonEmpty(40),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmpty(10),
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmpty(10),
  TURNSTILE_SECRET_KEY: optionalNonEmpty(8),
  UPSTASH_REDIS_REST_URL: optionalUrl,
  UPSTASH_REDIS_REST_TOKEN: optionalNonEmpty(8),
  DOKU_CLIENT_ID: optionalNonEmpty(4),
  DOKU_SECRET_KEY: optionalNonEmpty(16),
  DOKU_BASE_URL: z.string().url().default("https://api-sandbox.doku.com"),
  RESEND_API_KEY: optionalNonEmpty(8),
  RESEND_FROM_EMAIL: z.string().default("Indonesia Epic <bookings@indonesiaepic.com>"),
  RESEND_WEBHOOK_SECRET: optionalNonEmpty(16),
  RESEND_AUDIENCE_ID: optionalNonEmpty(8),
  MAILING_LIST_WEBHOOK_URL: optionalUrl,
  MAX_PENDING_BOOKINGS_PER_EMAIL: int(3),
  CHECKOUT_RATE_LIMIT_PER_MINUTE: int(10),
  LOOKUP_RATE_LIMIT_PER_MINUTE: int(5),
  NEWSLETTER_RATE_LIMIT_PER_MINUTE: int(5),
  PUBLIC_SITE_ORIGIN: optionalUrl,
  APP_PUBLIC_HOST: z.string().default("localhost:3000"),
  APP_PARTNER_HOST: z.string().default("partner.localhost:3000"),
  APP_ADMIN_HOST: z.string().default("admin.localhost:3000"),
  BOOKING_HOLD_MINUTES_DOKU: int(30),
  BOOKING_HOLD_MINUTES_BANK_TRANSFER: int(1440),
  MAGIC_LINK_TTL_DAYS_AFTER_DEPARTURE: int(7),
  B2B_OVERDUE_GRACE_DAYS: int(3),
  B2B_PRICE_ROUNDING_UNIT: int(1000),
  SETTLEMENT_BANK_NAME: z.string().default("Bank Mandiri"),
  SETTLEMENT_BANK_ACCOUNT_NUMBER: z.string().default("140-00-8899001-2"),
  SETTLEMENT_BANK_ACCOUNT_HOLDER: z.string().default("PT Indonesia Epic Tours & Travel"),
  FEATURE_DP: bool,
  FEATURE_B2B_CREDIT: bool,
  FEATURE_WHITE_LABEL_VOUCHER: bool,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  cached ??= serverEnvSchema.parse(process.env);
  return cached;
}

/** Test helper to clear memoized env after mutating `process.env`. */
export function resetServerEnvCache(): void {
  cached = undefined;
}
