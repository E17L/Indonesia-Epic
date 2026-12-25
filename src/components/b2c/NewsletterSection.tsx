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
    <section className="section newsletter-section" aria-labelledby="newsletter-heading">
      <div className="newsletter-terrace-backdrop" aria-hidden="true">
        {/* Exact stepped rice-terrace contour artwork exported from Figma */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/atlas/rice-terrace-lines.svg"
          alt=""
          width={734}
          height={410}
          className="newsletter-terrace-art"
          loading="lazy"
        />
      </div>

      <div className="container newsletter-grid" data-reveal="">
        <div className="newsletter-copy">
          <span className="annotation-caption newsletter-annotation">{t("annotation")}</span>
          <h2 id="newsletter-heading" className="newsletter-title">
            {t("title")}
          </h2>
          <p className="newsletter-subtitle">{t("subtitle")}</p>
        </div>

        <form onSubmit={handleSubmit} className="newsletter-form">
          <div className="newsletter-form-bar">
            <label className="newsletter-email-field">
              <span className="sr-only">{t("emailLabel")}</span>
              <input
                type="email"
                required
                maxLength={255}
                autoComplete="email"
                placeholder={t("emailPlaceholder")}
                className="newsletter-input-clean"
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
    </section>
  );
}
