import { createHash, randomBytes } from "node:crypto";
import type { AppLocale } from "@/i18n/routing";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Hashes a raw guest magic-link token with SHA-256. Raw tokens are never stored in DB (`FR-06`). */
export function hashMagicLinkToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/** Generates a 256-bit cryptographically random URL-safe token and its SHA-256 hex hash. */
export function generateMagicLinkToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString("base64url");
  return {
    rawToken,
    tokenHash: hashMagicLinkToken(rawToken),
  };
}

export function isPlausibleMagicLinkToken(rawToken: string | null | undefined): rawToken is string {
  return typeof rawToken === "string" && TOKEN_PATTERN.test(rawToken.trim());
}

/**
 * Computes reusable guest magic-link expiration (`DECISIONS.md` A2):
 * `departureDate` (end of day UTC) + `ttlDaysAfterDeparture` days, with a floor of `now + 24h`.
 */
export function computeMagicLinkExpiry(
  departureDate: string,
  ttlDaysAfterDeparture: number,
  nowMs: number = Date.now(),
): Date {
  const depEndMs = Date.parse(`${departureDate}T23:59:59.000Z`);
  const baseMs = Number.isNaN(depEndMs) ? nowMs : depEndMs;
  const targetMs = Math.max(nowMs + DAY_MS, baseMs + ttlDaysAfterDeparture * DAY_MS);
  return new Date(targetMs);
}

export function buildGuestMagicLinkUrl(
  publicOrigin: string,
  locale: AppLocale,
  rawToken: string,
): string {
  const origin = publicOrigin.replace(/\/$/, "");
  return `${origin}/${locale}/bookings/access/${encodeURIComponent(rawToken)}`;
}
