"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { CmsDestination } from "@/server/cms/types";

type TripStyleKey = "all" | "snorkel" | "culture" | "sailing" | "volcanoes";

/**
 * Temporary placeholder trip-style classification by destination slug.
 * Will be replaced by a CMS-managed `tripStyle` taxonomy field once added in WordPress.
 */
const PLACEHOLDER_STYLE_BY_SLUG: Record<string, Exclude<TripStyleKey, "all">> = {
  "raja-ampat": "snorkel",
  "bali-nusa-penida": "culture",
  "komodo-flores": "sailing",
  "east-java-volcanoes": "volcanoes",
};

function resolvePlaceholderStyle(slug: string): Exclude<TripStyleKey, "all"> {
  return PLACEHOLDER_STYLE_BY_SLUG[slug] ?? "culture";
}

function DestinationOverlayTile({
  destination,
  styleLabel,
  isLead,
}: {
  destination: CmsDestination;
  styleLabel: string;
  isLead?: boolean;
}) {
  return (
    <Link
      href={`/destinations/${destination.slug}`}
      className={isLead ? "card card-overlay destination-bento-lead-card" : "card card-overlay"}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={destination.heroImage.url}
        alt={destination.heroImage.alt}
        width={destination.heroImage.width}
        height={destination.heroImage.height}
        className="card-overlay-media"
        loading="lazy"
      />
      <div className="card-overlay-scrim" aria-hidden="true" />
      <span className="destination-style-badge">{styleLabel}</span>
      <div className="card-overlay-content">
        <h3 className={isLead ? "card-overlay-title card-overlay-title-lg" : "card-overlay-title"}>
          {destination.name}{" "}
          <span className="link-arrow-diag" aria-hidden="true">
            ↗
          </span>
        </h3>
        <p className="card-overlay-summary">{destination.tagline}</p>
      </div>
    </Link>
  );
}

export function HomeDestinationsBento({
  destinations,
}: {
  destinations: CmsDestination[];
}) {
  const t = useTranslations("home");
  const [selectedStyle, setSelectedStyle] = useState<TripStyleKey>("all");

  const styleLabels: Record<TripStyleKey, string> = {
    all: t("tripStyleAll"),
    snorkel: t("tripStyleSnorkel"),
    culture: t("tripStyleCulture"),
    sailing: t("tripStyleSailing"),
    volcanoes: t("tripStyleVolcanoes"),
  };

  // Only show style filter pills that match at least one published destination
  const presentStyles = Array.from(
    new Set(destinations.map((d) => resolvePlaceholderStyle(d.slug))),
  );
  const filterOptions: TripStyleKey[] = ["all", ...presentStyles];

  const filtered =
    selectedStyle === "all"
      ? destinations.slice(0, 3)
      : destinations.filter((d) => resolvePlaceholderStyle(d.slug) === selectedStyle);

  const [leadDestination, ...stackDestinations] = filtered;
  const isSingleCard = filtered.length <= 1;

  return (
    <section className="section section-atlas-gallery">
      <div className="container destinations-bento-section">
        <aside className="destinations-filter-panel" data-reveal="">
          <div className="destinations-filter-top">
            <h2>{t("featuredDestinations")}</h2>
            <p className="destinations-filter-sub">{t("browseByTripStyle")}</p>

            <div
              className="destinations-filter-pills"
              role="group"
              aria-label={t("browseByTripStyle")}
            >
              {filterOptions.map((styleKey) => {
                const isActive = selectedStyle === styleKey;
                return (
                  <button
                    key={styleKey}
                    type="button"
                    className={
                      isActive
                        ? "trip-style-pill trip-style-pill-active"
                        : "trip-style-pill"
                    }
                    aria-pressed={isActive}
                    onClick={() => setSelectedStyle(styleKey)}
                  >
                    {isActive ? (
                      <span className="trip-style-check" aria-hidden="true">
                        ✓
                      </span>
                    ) : null}
                    <span>{styleLabels[styleKey]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="destinations-filter-footer">
            <p className="destinations-filter-count">
              {t("featuredDestinationsCount", { count: filtered.length })}
            </p>
            <Link href="/destinations" className="section-link">
              {t("viewAllDestinations")}{" "}
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </aside>

        <div
          className={
            isSingleCard
              ? "destinations-bento-grid destinations-bento-grid-single"
              : "destinations-bento-grid"
          }
        >
          {leadDestination ? (
            <div className="destinations-bento-lead">
              <DestinationOverlayTile
                destination={leadDestination}
                styleLabel={styleLabels[resolvePlaceholderStyle(leadDestination.slug)]}
                isLead
              />
            </div>
          ) : null}

          {stackDestinations.length > 0 ? (
            <div className="destinations-bento-stack">
              {stackDestinations.slice(0, 2).map((d) => (
                <DestinationOverlayTile
                  key={d.id}
                  destination={d}
                  styleLabel={styleLabels[resolvePlaceholderStyle(d.slug)]}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
