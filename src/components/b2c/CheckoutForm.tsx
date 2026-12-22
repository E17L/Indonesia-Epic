"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useB2cCheckout } from "@/hooks/useB2cCheckout";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatShortDate } from "@/lib/formatters";
import type { CheckoutPageContextDto } from "@/server/services/checkout-service";

export function CheckoutForm({
  context,
  locale,
}: {
  context: CheckoutPageContextDto;
  locale: AppLocale;
}) {
  const t = useTranslations("checkout");

  const checkout = useB2cCheckout({
    schedule: context.schedule,
    locale,
    prefilledContact: context.prefilledContact,
  });

  const adultSubtotal = checkout.adultCount * context.schedule.publicPriceAdult;
  const childSubtotal = checkout.childCount * context.schedule.publicPriceChild;
  const canIncreaseTotal = checkout.adultCount + checkout.childCount < checkout.maxSeats;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await checkout.submitCheckout();
  }

  return (
    <form onSubmit={handleSubmit} className="detail-grid checkout-grid">
      <div className="checkout-steps">
        {checkout.errorMessage ? (
          <div role="alert" className="alert-banner alert-error">
            {checkout.errorMessage}
          </div>
        ) : null}

        <section className="checkout-step" aria-labelledby="party-heading">
          <div className="step-header">
            <span className="step-badge step-badge-mint" aria-hidden="true">
              01
            </span>
            <h2 id="party-heading" className="step-title">
              {t("partySection")}
            </h2>
          </div>

          <div className="stepper-list">
            <div className="stepper-row">
              <div>
                <div className="stepper-label">{t("adultsLabel")}</div>
                <div className="stepper-sublabel">
                  {formatCurrency(context.schedule.publicPriceAdult, context.schedule.currency, locale)}{" "}
                  {t("eachSuffix")}
                </div>
              </div>
              <div className="stepper-control">
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={t("decreaseAdults")}
                  disabled={checkout.adultCount <= 1}
                  onClick={() => checkout.setAdultCount(Math.max(1, checkout.adultCount - 1))}
                >
                  −
                </button>
                <span className="stepper-count" aria-live="polite">
                  {checkout.adultCount}
                </span>
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={t("increaseAdults")}
                  disabled={!canIncreaseTotal}
                  onClick={() => checkout.setAdultCount(checkout.adultCount + 1)}
                >
                  +
                </button>
              </div>
            </div>

            <div className="stepper-row">
              <div>
                <div className="stepper-label">{t("childrenLabel")}</div>
                <div className="stepper-sublabel">
                  {formatCurrency(context.schedule.publicPriceChild, context.schedule.currency, locale)}{" "}
                  {t("eachSuffix")}
                </div>
              </div>
              <div className="stepper-control">
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={t("decreaseChildren")}
                  disabled={checkout.childCount <= 0}
                  onClick={() => checkout.setChildCount(Math.max(0, checkout.childCount - 1))}
                >
                  −
                </button>
                <span className="stepper-count" aria-live="polite">
                  {checkout.childCount}
                </span>
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={t("increaseChildren")}
                  disabled={!canIncreaseTotal}
                  onClick={() => checkout.setChildCount(checkout.childCount + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="checkout-step" aria-labelledby="contact-heading">
          <div className="step-header">
            <span className="step-badge step-badge-warm" aria-hidden="true">
              02
            </span>
            <h2 id="contact-heading" className="step-title">
              {t("contactSection")}
            </h2>
          </div>
          <p className="step-hint">{t("contactHint")}</p>

          <div className="form-stack">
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

            <div className="form-two-col">
              <label className="field">
                <span className="field-label">{t("contactEmail")}</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  autoComplete="email"
                  placeholder="traveler@example.com"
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
          </div>
        </section>

        <section className="checkout-step" aria-labelledby="participants-heading">
          <div className="step-header">
            <span className="step-badge step-badge-warm" aria-hidden="true">
              03
            </span>
            <h2 id="participants-heading" className="step-title">
              {t("participantsSection")}
            </h2>
          </div>

          <div className="form-stack">
            {checkout.adultDrafts.map((draft, idx) => (
              <div key={`adult-${idx}`} className="manifest-group">
                <p className="manifest-traveler-label">{t("adultTraveler", { index: idx + 1 })}</p>
                <div className="form-two-col">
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
                </div>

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
            ))}

            {checkout.childDrafts.map((draft, idx) => (
              <div key={`child-${idx}`} className="manifest-group">
                <p className="manifest-traveler-label">{t("childTraveler", { index: idx + 1 })}</p>
                <div className="form-two-col">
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
                </div>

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
            ))}
          </div>
        </section>
      </div>

      <aside className="surface-panel order-summary-card" aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="panel-heading order-summary-heading">
          {t("tripSummary")}
        </h2>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={context.heroImage.url}
          alt={context.heroImage.alt}
          width={context.heroImage.width}
          height={context.heroImage.height}
          className="order-summary-media"
        />

        <div>
          <p className="order-summary-title">{context.packageTitle}</p>
          <p className="order-summary-meta">
            {formatShortDate(context.schedule.departureDate, locale)} –{" "}
            {formatShortDate(context.schedule.returnDate, locale)} · {context.destinationName}
          </p>
        </div>

        <div className="summary-lines">
          <div className="summary-line">
            <span className="muted-copy">
              {t("adultsLabel")} × {checkout.adultCount}
            </span>
            <strong>{formatCurrency(adultSubtotal, context.schedule.currency, locale)}</strong>
          </div>
          <div className="summary-line">
            <span className="muted-copy">
              {t("childrenLabel")} × {checkout.childCount}
            </span>
            <strong>{formatCurrency(childSubtotal, context.schedule.currency, locale)}</strong>
          </div>
        </div>

        <div className="summary-total-row">
          <span>{t("estimatedTotal")}</span>
          <strong>
            {formatCurrency(checkout.estimatedTotal, context.schedule.currency, locale)}
          </strong>
        </div>

        <button type="submit" className="btn btn-primary btn-full" disabled={checkout.submitting}>
          {checkout.submitting ? t("reserving") : t("payWithDoku")}
        </button>

        <p className="panel-note">{t("serverPriceNote")}</p>
      </aside>
    </form>
  );
}
