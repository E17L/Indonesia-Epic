import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { CmsBlogPost, CmsDestination, CmsTourPackage } from "@/server/cms/types";

export type DestinationCardVariant = "default" | "overlay";
export type PackageCardVariant = "default" | "featured" | "compact";
export type BlogPostCardVariant = "default" | "overlay" | "compact";

export async function DestinationCard({
  destination,
  variant = "default",
}: {
  destination: CmsDestination;
  variant?: DestinationCardVariant;
}) {
  const t = await getTranslations("destinations");

  if (variant === "overlay") {
    return (
      <Link href={`/destinations/${destination.slug}`} className="card card-overlay" data-reveal="">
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
        <div className="card-overlay-content">
          <h3 className="card-overlay-title">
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

  return (
    <article className="card card-destination" data-reveal="">
      <div className="card-media-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={destination.heroImage.url}
          alt={destination.heroImage.alt}
          width={destination.heroImage.width}
          height={destination.heroImage.height}
          className="card-media"
          loading="lazy"
        />
      </div>
      <div className="card-body">
        <h3 className="card-title">
          <Link href={`/destinations/${destination.slug}`}>{destination.name}</Link>
        </h3>
        <p className="card-summary">{destination.tagline}</p>
        <Link href={`/destinations/${destination.slug}`} className="card-cta">
          {t("exploreRegion")}{" "}
          <span className="link-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
    </article>
  );
}

export async function PackageCard({
  pkg,
  variant = "default",
  hasActiveSchedule = true,
}: {
  pkg: CmsTourPackage;
  variant?: PackageCardVariant;
  /** False grays out the photo when no active public departure schedule exists. */
  hasActiveSchedule?: boolean;
}) {
  const t = await getTranslations("packages");
  const isUnavailable = !hasActiveSchedule;
  const mediaClass = isUnavailable ? "card-media media-unavailable" : "card-media";
  const metaText = `${t("durationDaysLabel", { days: pkg.durationDays })} · ${pkg.destinationName}`;

  if (variant === "featured") {
    return (
      <article
        className={
          isUnavailable
            ? "card card-featured card-unavailable"
            : "card card-featured"
        }
        data-reveal=""
      >
        <div className="card-featured-media-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pkg.heroImage.url}
            alt={pkg.heroImage.alt}
            width={pkg.heroImage.width}
            height={pkg.heroImage.height}
            className={
              isUnavailable
                ? "card-featured-media media-unavailable"
                : "card-featured-media"
            }
            loading="lazy"
          />
        </div>
        <div className="card-featured-body">
          <div className="badge-row">
            <span className="card-featured-eyebrow">{metaText}</span>
            {isUnavailable ? (
              <span className="badge badge-sold">{t("noUpcomingSchedules")}</span>
            ) : null}
          </div>
          <h3 className="card-featured-title">
            <Link href={`/packages/${pkg.slug}`}>{pkg.title}</Link>
          </h3>
          <p className="card-featured-summary">{pkg.summary}</p>
          <div>
            <Link href={`/packages/${pkg.slug}`} className="btn btn-light">
              {t("viewDetails")}
            </Link>
          </div>
        </div>
      </article>
    );
  }

  if (variant === "compact") {
    return (
      <article
        className={
          isUnavailable
            ? "card card-compact card-unavailable"
            : "card card-compact"
        }
        data-reveal=""
      >
        <div className="card-compact-media-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pkg.heroImage.url}
            alt={pkg.heroImage.alt}
            width={pkg.heroImage.width}
            height={pkg.heroImage.height}
            className={
              isUnavailable
                ? "card-compact-media media-unavailable"
                : "card-compact-media"
            }
            loading="lazy"
          />
        </div>
        <div className="card-compact-body">
          <div className="badge-row">
            <span className="card-eyebrow">{metaText}</span>
            {isUnavailable ? (
              <span className="badge badge-sold">{t("noUpcomingSchedules")}</span>
            ) : null}
          </div>
          <h3 className="card-title">
            <Link href={`/packages/${pkg.slug}`}>{pkg.title}</Link>
          </h3>
          <Link href={`/packages/${pkg.slug}`} className="card-cta">
            {t("viewDetails")}{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </div>
      </article>
    );
  }

  return (
    <article className={isUnavailable ? "card card-unavailable" : "card"} data-reveal="">
      <div className="card-media-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={pkg.heroImage.url}
          alt={pkg.heroImage.alt}
          width={pkg.heroImage.width}
          height={pkg.heroImage.height}
          className={mediaClass}
          loading="lazy"
        />
      </div>
      <div className="card-body">
        <div className="badge-row">
          <span className="card-eyebrow">{metaText}</span>
          {isUnavailable ? (
            <span className="badge badge-sold">{t("noUpcomingSchedules")}</span>
          ) : null}
        </div>
        <h3 className="card-title">
          <Link href={`/packages/${pkg.slug}`}>{pkg.title}</Link>
        </h3>
        <p className="card-summary">{pkg.summary}</p>
        <Link href={`/packages/${pkg.slug}`} className="card-cta">
          {t("viewDetails")}{" "}
          <span className="link-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
    </article>
  );
}

export async function BlogPostCard({
  post,
  variant = "default",
}: {
  post: CmsBlogPost;
  variant?: BlogPostCardVariant;
}) {
  const t = await getTranslations("blog");
  const metaText = `${post.category} · ${t("readingTime", { minutes: post.readingMinutes })}`;

  if (variant === "overlay") {
    return (
      <Link href={`/blog/${post.slug}`} className="card card-overlay card-overlay-tall" data-reveal="">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={post.coverImage.url}
          alt={post.coverImage.alt}
          width={post.coverImage.width}
          height={post.coverImage.height}
          className="card-overlay-media"
          loading="lazy"
        />
        <div className="card-overlay-scrim" aria-hidden="true" />
        <div className="card-overlay-content">
          <span className="card-overlay-eyebrow">{metaText}</span>
          <h3 className="card-overlay-title">{post.title}</h3>
          <span className="card-overlay-cta">
            {t("readArticle")}{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </span>
        </div>
      </Link>
    );
  }

  if (variant === "compact") {
    return (
      <article className="card card-compact card-journal-compact" data-reveal="">
        <div className="card-compact-media-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.coverImage.url}
            alt={post.coverImage.alt}
            width={post.coverImage.width}
            height={post.coverImage.height}
            className="card-compact-media"
            loading="lazy"
          />
        </div>
        <div className="card-compact-body">
          <span className="card-eyebrow">{metaText}</span>
          <h3 className="card-title">
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>
          </h3>
          <Link href={`/blog/${post.slug}`} className="card-cta">
            {t("readArticle")}{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </div>
      </article>
    );
  }

  return (
    <article className="card" data-reveal="">
      <div className="card-media-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={post.coverImage.url}
          alt={post.coverImage.alt}
          width={post.coverImage.width}
          height={post.coverImage.height}
          className="card-media"
          loading="lazy"
        />
      </div>
      <div className="card-body">
        <div className="badge-row">
          <span className="card-eyebrow">{metaText}</span>
        </div>
        <h3 className="card-title">
          <Link href={`/blog/${post.slug}`}>{post.title}</Link>
        </h3>
        <p className="card-summary">{post.excerpt}</p>
        <Link href={`/blog/${post.slug}`} className="card-cta">
          {t("readArticle")}{" "}
          <span className="link-arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
    </article>
  );
}
