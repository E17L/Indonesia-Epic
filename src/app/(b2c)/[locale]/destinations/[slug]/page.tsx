import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackageCard } from "@/components/b2c/CatalogCards";
import { routing, type AppLocale } from "@/i18n/routing";
import {
  getPublishedDestinationBySlug,
  listPublishedDestinations,
  listPublishedPackages,
} from "@/server/cms/wordpress-client";

export const revalidate = 3600;

export async function generateStaticParams() {
  const items: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const destinations = await listPublishedDestinations(locale);
    for (const d of destinations) {
      items.push({ locale, slug: d.slug });
    }
  }
  return items;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const destination = await getPublishedDestinationBySlug(slug, locale);
  if (!destination) return {};
  return {
    title: destination.name,
    description: destination.tagline,
    alternates: {
      languages: { en: `/en/destinations/${slug}`, id: `/id/destinations/${slug}` },
    },
  };
}

export default async function DestinationDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const appLocale = locale as AppLocale;
  const [t, destination, packages] = await Promise.all([
    getTranslations("destinations"),
    getPublishedDestinationBySlug(slug, appLocale),
    listPublishedPackages(appLocale, { destinationSlug: slug }),
  ]);

  if (!destination) notFound();

  return (
    <main>
      <div className="page-header">
        <div className="container">
          <div className="badge-row">
            <span className="badge">{destination.region}</span>
          </div>
          <h1>{destination.name}</h1>
          <p>{destination.tagline}</p>
        </div>
      </div>

      <section className="section">
        <div className="container detail-grid">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={destination.heroImage.url}
              alt={destination.heroImage.alt}
              width={destination.heroImage.width}
              height={destination.heroImage.height}
              className="detail-hero-img"
            />
            <p style={{ fontSize: "1.02rem" }}>{destination.description}</p>
          </div>
          <aside className="surface-panel">
            <h2 style={{ marginTop: 0, fontSize: "1.2rem" }}>{t("highlights")}</h2>
            <ul className="check-list">
              {destination.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <div className="section-header">
            <h2>{t("packagesInRegion", { name: destination.name })}</h2>
          </div>
          {packages.length === 0 ? (
            <p style={{ color: "var(--ink-muted)" }}>{t("noPackagesYet")}</p>
          ) : (
            <div className="card-grid">
              {packages.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
