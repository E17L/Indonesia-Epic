"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export interface HeroSlide {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
  caption: string;
}

const CYCLE_INTERVAL_MS = 5000;
const CROSSFADE_CLEAR_MS = 1250;

export function HomeHeroShowcase({
  slides,
  title,
  subtitle,
  primaryCtaLabel,
  secondaryCtaLabel,
}: {
  slides: HeroSlide[];
  title: string;
  subtitle: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
}) {
  const t = useTranslations("home");
  const count = slides.length;
  const [slideState, setSlideState] = useState<{ active: number; previous: number | null }>({
    active: 0,
    previous: null,
  });
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (count < 2 || isPaused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSlideState((prev) => ({
        active: (prev.active + 1) % count,
        previous: prev.active,
      }));
    }, CYCLE_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [count, isPaused, slideState.active]);

  useEffect(() => {
    if (slideState.previous === null) return;
    const clearTimer = window.setTimeout(() => {
      setSlideState((prev) => ({ ...prev, previous: null }));
    }, CROSSFADE_CLEAR_MS);

    return () => window.clearTimeout(clearTimer);
  }, [slideState.active, slideState.previous]);

  const currentIndex = count > 0 ? slideState.active % count : 0;
  const prevIndex = slideState.previous;
  const previewIndices: number[] = [];
  if (count > 1) previewIndices.push((currentIndex + 1) % count);
  if (count > 2) previewIndices.push((currentIndex + 2) % count);

  function selectSlide(targetIndex: number) {
    if (count < 2) return;
    setSlideState((prev) => {
      const normalized = ((targetIndex % count) + count) % count;
      if (normalized === prev.active) return prev;
      return { active: normalized, previous: prev.active };
    });
  }

  return (
    <section
      className={isPaused ? "hero-atlas hero-atlas-paused" : "hero-atlas"}
      aria-label={t("heroGalleryLabel")}
    >
      {/* Full-bleed cycling photographic backdrop */}
      <div className="hero-atlas-backdrop" aria-hidden="true">
        {slides.map((slide, idx) => {
          const isCurrent = idx === currentIndex;
          const isPrevious = prevIndex !== null && idx === prevIndex && idx !== currentIndex;
          const slideClass = isCurrent
            ? "hero-atlas-bg-slide hero-atlas-bg-active"
            : isPrevious
              ? "hero-atlas-bg-slide hero-atlas-bg-exit"
              : "hero-atlas-bg-slide";
          return (
            <div key={`bg-${slide.id}`} className={slideClass}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={slide.url}
                alt=""
                width={slide.width}
                height={slide.height}
                className="hero-atlas-bg-img"
                loading="eager"
                decoding="async"
              />
            </div>
          );
        })}
        <div className="hero-atlas-scrim-bottom" />
        <div className="hero-atlas-scrim-left" />
      </div>

      {/* Foreground content grid */}
      <div className="container hero-atlas-grid">
        <div className="hero-atlas-copy">
          <span className="hero-accent-rule" aria-hidden="true" />
          <h1>{title}</h1>
          <p>{subtitle}</p>
          <div className="hero-actions">
            <Link href="/packages" className="btn btn-primary hero-atlas-cta">
              {primaryCtaLabel}
            </Link>
            <Link href="/destinations" className="hero-atlas-link">
              {secondaryCtaLabel}{" "}
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </div>

        {count > 1 ? (
          <div
            className="hero-atlas-showcase"
            role="region"
            aria-roledescription="carousel"
            aria-label={t("heroGalleryLabel")}
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onFocus={() => setIsPaused(true)}
            onBlur={() => setIsPaused(false)}
          >
            <div className="hero-atlas-thumbs">
              {previewIndices.map((slideIdx) => {
                const slide = slides[slideIdx]!;
                return (
                  <figure key={`preview-${slide.id}`} className="hero-atlas-thumb-figure">
                    <button
                      type="button"
                      className="hero-atlas-thumb-trigger"
                      onClick={() => selectSlide(slideIdx)}
                      aria-label={t("heroNextPhoto", { caption: slide.caption })}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={slide.url}
                        alt={slide.alt}
                        width={slide.width}
                        height={slide.height}
                        className="hero-atlas-thumb-img"
                        loading="eager"
                        decoding="async"
                      />
                    </button>
                    <figcaption className="annotation-caption hero-atlas-caption">
                      {slide.caption}
                    </figcaption>
                  </figure>
                );
              })}
            </div>

            <div className="hero-atlas-dots" role="group" aria-label={t("heroGalleryLabel")}>
              {slides.map((slide, idx) => (
                <button
                  key={`dot-${slide.id}`}
                  type="button"
                  className={
                    idx === currentIndex
                      ? "hero-atlas-dot hero-atlas-dot-active"
                      : "hero-atlas-dot"
                  }
                  aria-label={t("heroSelectPhoto", { index: idx + 1, caption: slide.caption })}
                  aria-pressed={idx === currentIndex}
                  onClick={() => selectSlide(idx)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
