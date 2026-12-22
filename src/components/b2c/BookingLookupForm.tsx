"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useBookingLookup } from "@/hooks/useGuestBooking";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";

export interface EditorialSplitPhoto {
  url: string;
  alt: string;
  width: number;
  height: number;
  caption: string;
}

export function BookingLookupForm({
  locale,
  editorialPhoto,
}: {
  locale: AppLocale;
  editorialPhoto?: EditorialSplitPhoto | null;
}) {
  const t = useTranslations("bookingAccess");
  const lookup = useBookingLookup(locale);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await lookup.submitLookup();
  }

  return (
    <section className="section section-surface">
      <div className="container editorial-split">
        {editorialPhoto ? (
          <figure className="editorial-split-figure" data-reveal="">
            <div className="editorial-split-photo-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={editorialPhoto.url}
                alt={editorialPhoto.alt}
                width={editorialPhoto.width}
                height={editorialPhoto.height}
                className="editorial-split-photo"
              />
            </div>
            <figcaption className="editorial-split-caption">
              {editorialPhoto.caption}
            </figcaption>
          </figure>
        ) : null}

        <section className="editorial-split-form" aria-labelledby="lookup-heading">
          <h1 id="lookup-heading" className="split-form-heading">
            {t("lookupTitle")}
          </h1>
          <p className="muted-copy">{t("lookupSubtitle")}</p>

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
                placeholder="TRV-..."
                className="input mono-code"
                value={lookup.bookingReference}
                onChange={(e) => lookup.setBookingReference(e.target.value)}
              />
              <span className="field-hint">{t("referenceHint")}</span>
            </label>

            <label className="field">
              <span className="field-label">{t("emailLabel")}</span>
              <input
                type="email"
                required
                maxLength={255}
                placeholder="name@example.com"
                autoComplete="email"
                className="input"
                value={lookup.email}
                onChange={(e) => lookup.setEmail(e.target.value)}
              />
            </label>

            <button type="submit" className="btn btn-primary btn-full" disabled={lookup.submitting}>
              {lookup.submitting ? t("sendingBtn") : t("sendLinkBtn")}
            </button>

            <Link href="/packages" className="section-link">
              {t("backToPackages")} →
            </Link>
          </form>
        </section>
      </div>
    </section>
  );
}
