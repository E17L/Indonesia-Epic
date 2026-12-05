import { randomInt } from "node:crypto";

/** Crockford base32 (no I, L, O, U) — unambiguous when read aloud or typed. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BUSINESS_TZ = "Asia/Jakarta";

function ymdInJakarta(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return parts.replaceAll("-", "");
}

/** Booking reference `TRV-YYYYMMDD-XXXXXX` (DECISIONS.md C10). */
export function generateBookingReference(now: Date = new Date()): string {
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += ALPHABET[randomInt(ALPHABET.length)];
  return `TRV-${ymdInJakarta(now)}-${suffix}`;
}

export const BOOKING_REFERENCE_PATTERN = /^TRV-\d{8}-[0-9A-HJKMNP-TV-Z]{6}$/;
