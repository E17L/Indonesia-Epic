"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useB2cCheckout } from "@/hooks/useB2cCheckout";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type { CheckoutPageContextDto } from "@/server/services/checkout-service";

export function CheckoutForm({
  context,
  locale,
}: {
  context: CheckoutPageContextDto;
  locale: AppLocale;
}) {
  const t = useTranslations("checkout");
  const tPkg = useTranslations("packages");

  const checkout = useB2cCheckout({
    schedule: context.schedule,
    locale,
    prefilledContact: context.prefilledContact,
  });

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await checkout.submitCheckout();
  }

  return (
    <form onSubmit={handleSubmit} className="detail-grid">
      <div className="form-stack">
        {checkout.errorMessage ? (
          <div role="alert" className="alert-banner alert-error">
            {checkout.errorMessage}
          </div>
        ) : null}

        <section className="surface-panel form-stack" aria-labelledby="party-heading">
          <h2 id="party-heading" className="panel-heading">
            {t("partySection")}
          </h2>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">
                {t("adultsLabel")} ({formatCurrency(context.schedule.publicPriceAdult, context.schedule.currency, locale)})
              </span>
              <input
                type="number"
                required
                min={1}
                max={checkout.maxSeats}
                className="input"
                value={checkout.adultCount}
                onChange={(e) => checkout.setAdultCount(Number(e.target.value))}
              />
            </label>

            <label className="field">
              <span className="field-label">
                {t("childrenLabel")} ({formatCurrency(context.schedule.publicPriceChild, context.schedule.currency, locale)})
              </span>
              <input
                type="number"
                required
                min={0}
                max={Math.max(0, checkout.maxSeats - checkout.adultCount)}
                className="input"
                value={checkout.childCount}
                onChange={(e) => checkout.setChildCount(Number(e.target.value))}
              />
            </label>
          </div>
        </section>

        <section className="surface-panel form-stack" aria-labelledby="contact-heading">
          <h2 id="contact-heading" className="panel-heading">
            {t("contactSection")}
          </h2>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">{t("contactName")}</span>
              <input
                type="text"
                required
                maxLength={255}
                autoComplete="name"
                className="input"
                value={checkout.contactName}
                onChange={(e) => checkout.setContactName(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">{t("contactEmail")}</span>
              <input
                type="email"
                required
                maxLength={255}
                autoComplete="email"
                className="input"
                value={checkout.contactEmail}
                onChange={(e) => checkout.setContactEmail(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">{t("contactPhone")}</span>
              <input
                type="tel"
                required
                maxLength={25}
                placeholder="+62 812-3456-7890"
                autoComplete="tel"
                className="input"
                value={checkout.contactPhone}
                onChange={(e) => checkout.setContactPhone(e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="surface-panel form-stack" aria-labelledby="participants-heading">
          <div>
            <h2 id="participants-heading" className="panel-heading">
              {t("participantsSection")}
            </h2>
            <p className="panel-subtitle">{t("participantsHint")}</p>
          </div>

          {checkout.adultDrafts.map((draft, idx) => (
            <div key={`adult-${idx}`} className="schedule-card">
              <strong>{t("adultTraveler", { index: idx + 1 })}</strong>
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">{t("fullName")}</span>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    className="input"
                    value={draft.fullName}
                    onChange={(e) => checkout.updateAdultDraft(idx, { fullName: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span className="field-label">{t("identityNumber")}</span>
                  <input
                    type="text"
                    maxLength={100}
                    className="input"
                    value={draft.identityNumber}
                    onChange={(e) =>
                      checkout.updateAdultDraft(idx, { identityNumber: e.target.value })
                    }
                  />
                </label>

                <label className="field">
                  <span className="field-label">{t("specialRequests")}</span>
                  <input
                    type="text"
                    maxLength={500}
                    className="input"
                    value={draft.specialRequests}
                    onChange={(e) =>
                      checkout.updateAdultDraft(idx, { specialRequests: e.target.value })
                    }
                  />
                </label>
              </div>
            </div>
          ))}

          {checkout.childDrafts.map((draft, idx) => (
            <div key={`child-${idx}`} className="schedule-card">
              <strong>{t("childTraveler", { index: idx + 1 })}</strong>
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">{t("fullName")}</span>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    className="input"
                    value={draft.fullName}
                    onChange={(e) => checkout.updateChildDraft(idx, { fullName: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span className="field-label">{t("identityNumber")}</span>
                  <input
                    type="text"
                    maxLength={100}
                    className="input"
                    value={draft.identityNumber}
                    onChange={(e) =>
                      checkout.updateChildDraft(idx, { identityNumber: e.target.value })
                    }
                  />
                </label>

                <label className="field">
                  <span className="field-label">{t("specialRequests")}</span>
                  <input
                    type="text"
                    maxLength={500}
                    className="input"
                    value={draft.specialRequests}
                    onChange={(e) =>
                      checkout.updateChildDraft(idx, { specialRequests: e.target.value })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </section>
      </div>

      <aside className="surface-panel form-stack" aria-labelledby="summary-heading">
        <div className="badge-row">
          <span className="badge badge-brand">
            {tPkg("duration", { days: context.durationDays, nights: context.durationNights })}
          </span>
          <span className="badge badge-ok">
            {t("seatsAvailable", { count: context.schedule.availableSlots })}
          </span>
        </div>

        <h2 id="summary-heading" className="panel-heading">
          {context.packageTitle}
        </h2>

        <div className="schedule-card">
          <div className="schedule-dates">
            {t("datesLabel")}: {formatShortDate(context.schedule.departureDate, locale)} →{" "}
            {formatShortDate(context.schedule.returnDate, locale)}
          </div>
          <div className="schedule-cutoff">
            {tPkg("cutoff")}: {formatCutoffWib(context.schedule.bookingCutoffAt, locale)}
          </div>
        </div>

        <div className="stat-card">
          <p className="stat-label">{t("estimatedTotal")}</p>
          <p className="stat-value">
            {formatCurrency(checkout.estimatedTotal, context.schedule.currency, locale)}
          </p>
          <p className="panel-note">{t("serverPriceNote")}</p>
        </div>

        <button type="submit" className="btn btn-primary" disabled={checkout.submitting}>
          {checkout.submitting ? t("reserving") : t("payWithDoku")}
        </button>
      </aside>
    </form>
  );
}
