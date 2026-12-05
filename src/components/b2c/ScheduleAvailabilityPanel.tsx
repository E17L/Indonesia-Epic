"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { PublicScheduleDto } from "@/server/services/public-schedule-service";

function formatMoney(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale === "id" ? "id-ID" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(isoDate: string, locale: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatCutoffWib(isoTimestamp: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(isoTimestamp));
}

type FetchState =
  | { forSlug: string; status: "ok"; schedules: PublicScheduleDto[] }
  | { forSlug: string; status: "error" };

/**
 * Fetches live departure availability from `/api/packages/[slug]/availability`
 * (`Cache-Control: no-store`) so static ISR HTML never serves stale seat counts.
 */
export function ScheduleAvailabilityPanel({ slug, locale }: { slug: string; locale: string }) {
  const t = useTranslations("packages");
  const [state, setState] = useState<FetchState | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/packages/${encodeURIComponent(slug)}/availability`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { schedules?: PublicScheduleDto[] };
        if (active) setState({ forSlug: slug, status: "ok", schedules: data.schedules ?? [] });
      })
      .catch(() => {
        if (active) setState({ forSlug: slug, status: "error" });
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const current = state?.forSlug === slug ? state : null;

  return (
    <aside className="surface-panel" aria-labelledby="departures-heading">
      <h2 id="departures-heading" style={{ marginTop: 0, fontSize: "1.25rem" }}>
        {t("departuresTitle")}
      </h2>
      <p style={{ color: "var(--ink-muted)", fontSize: "0.9rem", marginTop: "0.25rem" }}>
        {t("departuresSubtitle")}
      </p>

      {current === null ? (
        <p aria-live="polite" style={{ color: "var(--ink-muted)", fontSize: "0.92rem" }}>
          {t("loadingSchedules")}
        </p>
      ) : current.status === "error" ? (
        <p role="alert" style={{ color: "var(--sold-ink)", fontSize: "0.92rem" }}>
          {t("scheduleError")}
        </p>
      ) : current.schedules.length === 0 ? (
        <p style={{ color: "var(--ink-muted)", fontSize: "0.92rem", marginBottom: 0 }}>
          {t("noSchedules")}
        </p>
      ) : (
        <div className="schedule-list">
          {current.schedules.map((s) => (
            <div key={s.id} className="schedule-card">
              <div className="schedule-top">
                <span className="schedule-dates">
                  {formatDate(s.departureDate, locale)} → {formatDate(s.returnDate, locale)}
                </span>
                <span className={`badge ${s.isFull ? "badge-sold" : "badge-ok"}`}>
                  {s.isFull ? t("soldOut") : t("seatsLeft", { count: s.availableSlots })}
                </span>
              </div>
              <div className="schedule-prices">
                <span>
                  <strong>{t("adultRate")}:</strong> {formatMoney(s.publicPriceAdult, s.currency, locale)}
                </span>
                <span>
                  <strong>{t("childRate")}:</strong> {formatMoney(s.publicPriceChild, s.currency, locale)}
                </span>
              </div>
              <div className="schedule-cutoff">
                {t("cutoff")}: {formatCutoffWib(s.bookingCutoffAt, locale)}
              </div>
              <button type="button" className="btn btn-primary" disabled title={t("checkoutSoon")}>
                {s.isFull ? t("soldOut") : t("selectDeparture")}
              </button>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
