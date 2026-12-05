import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { CmsBlogPost, CmsDestination, CmsTourPackage } from "@/server/cms/types";

export async function DestinationCard({ destination }: { destination: CmsDestination }) {
  const t = await getTranslations("destinations");
  return (
    <article className="card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={destination.heroImage.url}
        alt={destination.heroImage.alt}
        width={destination.heroImage.width}
        height={destination.heroImage.height}
        className="card-media"
        loading="lazy"
      />
      <div className="card-body">
        <div className="badge-row">
          <span className="badge">{destination.region}</span>
        </div>
        <h3 className="card-title">
          <Link href={`/destinations/${destination.slug}`}>{destination.name}</Link>
        </h3>
        <p className="card-summary">{destination.tagline}</p>
        <Link href={`/destinations/${destination.slug}`} className="card-cta">
          {t("exploreRegion")} →
        </Link>
      </div>
    </article>
  );
}

export async function PackageCard({ pkg }: { pkg: CmsTourPackage }) {
  const t = await getTranslations("packages");
  return (
    <article className="card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={pkg.heroImage.url}
        alt={pkg.heroImage.alt}
        width={pkg.heroImage.width}
        height={pkg.heroImage.height}
        className="card-media"
        loading="lazy"
      />
      <div className="card-body">
        <div className="badge-row">
          <span className="badge badge-brand">
            {t("duration", { days: pkg.durationDays, nights: pkg.durationNights })}
          </span>
          <span className="badge">{pkg.destinationName}</span>
        </div>
        <h3 className="card-title">
          <Link href={`/packages/${pkg.slug}`}>{pkg.title}</Link>
        </h3>
        <p className="card-summary">{pkg.summary}</p>
        <Link href={`/packages/${pkg.slug}`} className="card-cta">
          {t("viewDetails")} →
        </Link>
      </div>
    </article>
  );
}

export async function BlogPostCard({ post }: { post: CmsBlogPost }) {
  const t = await getTranslations("blog");
  return (
    <article className="card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={post.coverImage.url}
        alt={post.coverImage.alt}
        width={post.coverImage.width}
        height={post.coverImage.height}
        className="card-media"
        loading="lazy"
      />
      <div className="card-body">
        <div className="badge-row">
          <span className="badge">{post.category}</span>
          <span className="badge">{t("readingTime", { minutes: post.readingMinutes })}</span>
        </div>
        <h3 className="card-title">
          <Link href={`/blog/${post.slug}`}>{post.title}</Link>
        </h3>
        <p className="card-summary">{post.excerpt}</p>
        <Link href={`/blog/${post.slug}`} className="card-cta">
          {t("readArticle")} →
        </Link>
      </div>
    </article>
  );
}
