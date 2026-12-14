"use client";

import { useTranslations } from "next-intl";
import { usePackageAvailability } from "@/hooks/usePackageAvailability";
import { Link } from "@/i18n/navigation";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";

export function ScheduleAvailabilityPanel({ slug, locale }: { slug: string; locale: string }) {
  const t = useTranslations("packages");
  const availability = usePackageAvailability(slug);

  return (
    <aside className="surface-panel" aria-labelledby="departures-heading">
      <h2 id="departures-heading" className="panel-heading">
        {t("departuresTitle")}
      </h2>
      <p className="panel-subtitle">{t("departuresSubtitle")}</p>

      {availability.status === "loading" ? (
        <p aria-live="polite" className="panel-note">
          {t("loadingSchedules")}
        </p>
      ) : availability.status === "error" ? (
        <p role="alert" className="panel-alert">
          {t("scheduleError")}
        </p>
      ) : availability.schedules.length === 0 ? (
        <p className="panel-note">{t("noSchedules")}</p>
      ) : (
        <div className="schedule-list">
          {availability.schedules.map((s) => (
            <div key={s.id} className="schedule-card">
              <div className="schedule-top">
                <span className="schedule-dates">
                  {formatShortDate(s.departureDate, locale)} → {formatShortDate(s.returnDate, locale)}
                </span>
                <span className={`badge ${s.isFull ? "badge-sold" : "badge-ok"}`}>
                  {s.isFull ? t("soldOut") : t("seatsLeft", { count: s.availableSlots })}
                </span>
              </div>
              <div className="schedule-prices">
                <span>
                  <strong>{t("adultRate")}:</strong> {formatCurrency(s.publicPriceAdult, s.currency, locale)}
                </span>
                <span>
                  <strong>{t("childRate")}:</strong> {formatCurrency(s.publicPriceChild, s.currency, locale)}
                </span>
              </div>
              <div className="schedule-cutoff">
                {t("cutoff")}: {formatCutoffWib(s.bookingCutoffAt, locale)}
              </div>
              {s.isFull ? (
                <button type="button" className="btn btn-primary" disabled>
                  {t("soldOut")}
                </button>
              ) : (
                <Link
                  href={`/checkout?packageSlug=${encodeURIComponent(slug)}&scheduleId=${encodeURIComponent(s.id)}`}
                  className="btn btn-primary"
                >
                  {t("selectDeparture")}
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
