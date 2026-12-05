const BUSINESS_TIME_ZONE = "Asia/Jakarta";

function intlTag(locale: string, englishRegion: "en-US" | "en-GB" = "en-GB"): string {
  return locale === "id" ? "id-ID" : englishRegion;
}

export function formatCurrency(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(intlTag(locale, "en-US"), {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortDate(isoDate: string, locale: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return new Intl.DateTimeFormat(intlTag(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatLongDate(isoTimestamp: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTag(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(isoTimestamp));
}

export function formatCutoffWib(isoTimestamp: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTag(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BUSINESS_TIME_ZONE,
  }).format(new Date(isoTimestamp));
}

export function getCurrentUtcYear(now: Date = new Date()): number {
  return now.getUTCFullYear();
}
