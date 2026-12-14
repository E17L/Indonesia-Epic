"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useBookingLookup } from "@/hooks/useGuestBooking";
import type { AppLocale } from "@/i18n/routing";

export function BookingLookupForm({ locale }: { locale: AppLocale }) {
  const t = useTranslations("bookingAccess");
  const lookup = useBookingLookup(locale);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await lookup.submitLookup();
  }

  return (
    <div className="auth-center">
      <section className="surface-panel auth-card" aria-labelledby="lookup-heading">
        <span className="badge badge-brand">Magic Link</span>
        <h1 id="lookup-heading" className="panel-heading">
          {t("lookupTitle")}
        </h1>
        <p className="panel-subtitle">{t("lookupSubtitle")}</p>

        <form onSubmit={handleSubmit} className="form-stack">
          {lookup.errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {lookup.errorMessage}
            </div>
          ) : null}

          {lookup.submittedMessage ? (
            <div role="status" className="alert-banner alert-success">
              {lookup.submittedMessage}
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">{t("referenceLabel")}</span>
            <input
              type="text"
              required
              maxLength={50}
              placeholder="TRV-20261214-ABCDEF"
              className="input mono-code"
              value={lookup.bookingReference}
              onChange={(e) => lookup.setBookingReference(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">{t("emailLabel")}</span>
            <input
              type="email"
              required
              maxLength={255}
              autoComplete="email"
              className="input"
              value={lookup.email}
              onChange={(e) => lookup.setEmail(e.target.value)}
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={lookup.submitting}>
            {lookup.submitting ? t("sendingBtn") : t("sendLinkBtn")}
          </button>
        </form>
      </section>
    </div>
  );
}
