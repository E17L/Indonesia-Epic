import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogPostCard, DestinationCard, PackageCard } from "@/components/b2c/CatalogCards";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import {
  listPublishedBlogPosts,
  listPublishedDestinations,
  listPublishedPackages,
} from "@/server/cms/wordpress-client";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    title: t("heroTitle"),
    description: t("heroSubtitle"),
    alternates: {
      languages: { en: "/en", id: "/id" },
    },
  };
}

export default async function StorefrontHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const appLocale = locale as AppLocale;
  const [t, destinations, packages, posts] = await Promise.all([
    getTranslations("home"),
    listPublishedDestinations(appLocale),
    listPublishedPackages(appLocale),
    listPublishedBlogPosts(appLocale),
  ]);

  return (
    <main>
      <section className="hero">
        <div className="container">
          <span className="hero-eyebrow">{t("eyebrow")}</span>
          <h1>{t("heroTitle")}</h1>
          <p>{t("heroSubtitle")}</p>
          <div className="btn-row">
            <Link href="/packages" className="btn btn-primary">
              {t("browsePackages")}
            </Link>
            <Link href="/destinations" className="btn btn-outline-light">
              {t("exploreDestinations")}
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <h2>{t("featuredDestinations")}</h2>
              <p>{t("featuredDestinationsSub")}</p>
            </div>
            <Link href="/destinations" className="section-link">
              {t("viewAllDestinations")} →
            </Link>
          </div>
          <div className="card-grid">
            {destinations.slice(0, 4).map((d) => (
              <DestinationCard key={d.id} destination={d} />
            ))}
          </div>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <div className="section-header">
            <div>
              <h2>{t("featuredPackages")}</h2>
              <p>{t("featuredPackagesSub")}</p>
            </div>
            <Link href="/packages" className="section-link">
              {t("viewAllPackages")} →
            </Link>
          </div>
          <div className="card-grid">
            {packages.slice(0, 4).map((p) => (
              <PackageCard key={p.id} pkg={p} />
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <h2>{t("latestJournal")}</h2>
              <p>{t("latestJournalSub")}</p>
            </div>
            <Link href="/blog" className="section-link">
              {t("readJournal")} →
            </Link>
          </div>
          <div className="card-grid">
            {posts.slice(0, 3).map((post) => (
              <BlogPostCard key={post.id} post={post} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
