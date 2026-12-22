"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useNewsletterSubscription } from "@/hooks/useNewsletterSubscription";
import type { AppLocale } from "@/i18n/routing";

export function NewsletterSection({
  locale,
  source = "storefront_home",
}: {
  locale: AppLocale;
  source?: string;
}) {
  const t = useTranslations("newsletter");
  const sub = useNewsletterSubscription(locale, source);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await sub.submit();
  }

  return (
    <section className="section section-mint newsletter-section" aria-labelledby="newsletter-heading">
      <div className="container">
        <div className="surface-panel newsletter-card" data-reveal="">
          <div className="newsletter-copy">
            <div className="newsletter-kicker-row">
              <span className="hero-accent-rule" aria-hidden="true" />
              <span className="annotation-caption">{t("annotation")}</span>
            </div>
            <h2 id="newsletter-heading" className="newsletter-title">
              {t("title")}
            </h2>
            <p className="newsletter-subtitle">{t("subtitle")}</p>
          </div>

          <form onSubmit={handleSubmit} className="newsletter-form">
            <div className="newsletter-input-row">
              <label className="newsletter-email-field">
                <span className="sr-only">{t("emailLabel")}</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  autoComplete="email"
                  placeholder={t("emailPlaceholder")}
                  className="input newsletter-input"
                  value={sub.email}
                  onChange={(e) => sub.setEmail(e.target.value)}
                />
              </label>

              {/* Honeypot field hidden visually and from assistive tech */}
              <div className="sr-only" aria-hidden="true">
                <label>
                  Website
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={sub.companyWebsite}
                    onChange={(e) => sub.setCompanyWebsite(e.target.value)}
                  />
                </label>
              </div>

              <button type="submit" className="btn btn-primary newsletter-submit" disabled={sub.submitting}>
                {sub.submitting ? t("subscribingBtn") : t("subscribeBtn")}
              </button>
            </div>

            {sub.status === "error" && sub.errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {sub.errorMessage}
              </div>
            ) : null}

            {sub.status === "subscribed" ? (
              <div role="status" className="alert-banner alert-success">
                {t("successSubscribed")}
              </div>
            ) : null}

            {sub.status === "already_subscribed" ? (
              <div role="status" className="alert-banner alert-success">
                {t("successAlready")}
              </div>
            ) : null}

            <p className="newsletter-privacy">{t("privacyNote")}</p>
          </form>
        </div>
      </div>
    </section>
  );
}
