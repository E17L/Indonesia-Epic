"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { getOffersLayoutMode } from "@/lib/offers-layout";
import type { CmsPromotion } from "@/server/cms/types";

export { getOffersLayoutMode, type OffersLayoutMode } from "@/lib/offers-layout";

export function OffersCarousel({
  heading,
  prevLabel,
  nextLabel,
  promotions,
}: {
  heading: string;
  prevLabel: string;
  nextLabel: string;
  promotions: CmsPromotion[];
}) {
  const mode = getOffersLayoutMode(promotions.length);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(mode === "carousel");

  useEffect(() => {
    if (mode !== "carousel") return;
    const el = trackRef.current;
    if (!el) return;

    const syncScrollState = () => {
      setCanPrev(el.scrollLeft > 4);
      setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };

    syncScrollState();
    el.addEventListener("scroll", syncScrollState, { passive: true });
    window.addEventListener("resize", syncScrollState);
    return () => {
      el.removeEventListener("scroll", syncScrollState);
      window.removeEventListener("resize", syncScrollState);
    };
  }, [mode, promotions.length]);

  if (mode === "hidden") return null;

  const scrollByCard = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const firstTile = el.querySelector<HTMLElement>(".offer-tile");
    const step = firstTile ? firstTile.offsetWidth + 20 : 380;
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  return (
    <section
      className="section section-surface offers-section"
      aria-labelledby="promotions-heading"
      data-offers-mode={mode}
    >
      <div className="container">
        <div className="offers-header" data-reveal="">
          <h2 id="promotions-heading" className="offers-heading">
            {heading}
          </h2>

          {mode === "carousel" ? (
            <div className="offers-nav-controls">
              <button
                type="button"
                className="offers-nav-btn"
                aria-label={prevLabel}
                disabled={!canPrev}
                onClick={() => scrollByCard(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                className="offers-nav-btn"
                aria-label={nextLabel}
                disabled={!canNext}
                onClick={() => scrollByCard(1)}
              >
                ›
              </button>
            </div>
          ) : null}
        </div>

        <div
          ref={trackRef}
          className={mode === "carousel" ? "offers-strip offers-strip-carousel" : "offers-strip"}
        >
          {promotions.map((promo) => {
            const cardClass =
              promo.tone === "brand"
                ? "card offer-tile offer-tile-brand"
                : promo.tone === "mint"
                  ? "card offer-tile offer-tile-mint"
                  : "card offer-tile offer-tile-lavender";

            const badgeClass =
              promo.tone === "brand"
                ? "offer-badge offer-badge-light"
                : promo.tone === "mint"
                  ? "offer-badge offer-badge-mint"
                  : "offer-badge offer-badge-orange";

            const highlightClass =
              promo.tone === "brand"
                ? "offer-highlight offer-highlight-light"
                : promo.tone === "mint"
                  ? "offer-highlight offer-highlight-mint"
                  : "offer-highlight offer-highlight-warm";

            return (
              <Link key={promo.id} href={promo.href} className={cardClass} data-reveal="">
                <div className="offer-tile-body">
                  {promo.eyebrow ? <span className={badgeClass}>{promo.eyebrow}</span> : null}
                  <h3 className="offer-tile-title">{promo.title}</h3>
                  {promo.summary ? <p className="offer-tile-summary">{promo.summary}</p> : null}
                  {promo.highlightLabel ? (
                    <span className={highlightClass}>{promo.highlightLabel}</span>
                  ) : null}
                </div>

                <div className="offer-tile-art" aria-hidden="true">
                  <div className="offer-tag-back" />
                  <div className="offer-tag-front">
                    <span className="offer-tag-symbol">
                      {promo.tone === "brand" ? "%" : promo.tone === "mint" ? "✦" : "→"}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
