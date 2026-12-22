"use client";

import { useTranslations } from "next-intl";
import { usePackageAvailability } from "@/hooks/usePackageAvailability";
import { Link } from "@/i18n/navigation";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";

export function ScheduleAvailabilityPanel({ slug, locale }: { slug: string; locale: string }) {
  const t = useTranslations("packages");
  const availability = usePackageAvailability(slug);

  return (
    <aside className="surface-panel surface-mint departures-panel" aria-labelledby="departures-heading">
      <h2 id="departures-heading" className="panel-heading departures-heading">
        {t("departuresTitle")}
      </h2>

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
            <div key={s.id} className="schedule-card schedule-card-surface">
              <div className="schedule-top">
                <span className={s.isFull ? "schedule-status schedule-status-sold" : "schedule-status schedule-status-ok"}>
                  {s.isFull ? t("soldOut") : `${t("availableLabel")} · ${t("seatsLeft", { count: s.availableSlots })}`}
                </span>
              </div>
              <div className="schedule-dates">
                {formatShortDate(s.departureDate, locale)} – {formatShortDate(s.returnDate, locale)}
              </div>
              <div className="schedule-prices">
                <span>
                  {t("adultRate")} {formatCurrency(s.publicPriceAdult, s.currency, locale)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t("childRate")} {formatCurrency(s.publicPriceChild, s.currency, locale)}
                </span>
              </div>
              <div className="schedule-cutoff">
                {t("cutoff")}: {formatCutoffWib(s.bookingCutoffAt, locale)}
              </div>
              <div>
                {s.isFull ? (
                  <button type="button" className="btn btn-sold-out" disabled>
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
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
