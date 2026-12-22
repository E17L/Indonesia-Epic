"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

export interface HeroSlide {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
  caption: string;
}

const CYCLE_INTERVAL_MS = 4500;

export function HomeHeroShowcase({ slides }: { slides: HeroSlide[] }) {
  const t = useTranslations("home");
  const count = slides.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (count < 2 || isPaused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, CYCLE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [count, isPaused]);

  if (count === 0) return null;

  const primaryIndex = activeIndex % count;
  const secondaryIndex = (primaryIndex + 1) % count;
  const primarySlide = slides[primaryIndex]!;
  const secondarySlide = slides[secondaryIndex]!;

  const advanceSlide = () => {
    if (count < 2) return;
    setActiveIndex((prev) => (prev + 1) % count);
  };

  return (
    <div
      className={isPaused ? "hero-showcase hero-showcase-paused" : "hero-showcase"}
      role="region"
      aria-roledescription="carousel"
      aria-label={t("heroGalleryLabel")}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="hero-showcase-grid">
        <figure className="hero-photo-figure hero-photo-primary-figure">
          <div className="hero-photo-frame hero-photo-primary">
            {slides.map((slide, idx) => {
              const isCurrent = idx === primaryIndex;
              const isPrevious = count > 1 && idx === (primaryIndex - 1 + count) % count;
              const slideClass = isCurrent
                ? "hero-slide hero-slide-primary-active"
                : isPrevious
                  ? "hero-slide hero-slide-primary-exit"
                  : "hero-slide";
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={`primary-${slide.id}`}
                  src={slide.url}
                  alt={slide.alt}
                  width={slide.width}
                  height={slide.height}
                  className={slideClass}
                  aria-hidden={!isCurrent}
                  loading={idx === 0 ? "eager" : "lazy"}
                />
              );
            })}
          </div>
          <figcaption
            key={`primary-cap-${primarySlide.id}`}
            className="annotation-caption hero-caption-animate"
          >
            {primarySlide.caption}
          </figcaption>
        </figure>

        {count > 1 ? (
          <figure className="hero-photo-figure hero-photo-secondary-figure">
            <button
              type="button"
              className="hero-photo-frame hero-photo-secondary hero-photo-trigger"
              onClick={advanceSlide}
              aria-label={t("heroNextPhoto", { caption: secondarySlide.caption })}
            >
              {slides.map((slide, idx) => {
                const isCurrent = idx === secondaryIndex;
                const isPrevious = idx === primaryIndex;
                const slideClass = isCurrent
                  ? "hero-slide hero-slide-secondary-active"
                  : isPrevious
                    ? "hero-slide hero-slide-secondary-exit"
                    : "hero-slide";
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`secondary-${slide.id}`}
                    src={slide.url}
                    alt={slide.alt}
                    width={slide.width}
                    height={slide.height}
                    className={slideClass}
                    aria-hidden={!isCurrent}
                    loading="lazy"
                  />
                );
              })}
            </button>
            <figcaption
              key={`secondary-cap-${secondarySlide.id}`}
              className="annotation-caption hero-caption-animate"
            >
              {secondarySlide.caption}
            </figcaption>
          </figure>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="hero-showcase-dots" role="group" aria-label={t("heroGalleryLabel")}>
          {slides.map((slide, idx) => (
            <button
              key={`dot-${slide.id}`}
              type="button"
              className={
                idx === primaryIndex
                  ? "hero-showcase-dot hero-showcase-dot-active"
                  : "hero-showcase-dot"
              }
              aria-label={t("heroSelectPhoto", { index: idx + 1, caption: slide.caption })}
              aria-pressed={idx === primaryIndex}
              onClick={() => setActiveIndex(idx)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
