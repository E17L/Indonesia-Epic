import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackageCard } from "@/components/b2c/CatalogCards";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getActiveSchedulePackageIds } from "@/server/services/public-schedule-service";
import {
  getDestinationDetailData,
  listLocalizedDestinationParams,
} from "@/server/services/storefront-service";

export const revalidate = 3600;

export async function generateStaticParams() {
  return listLocalizedDestinationParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const data = await getDestinationDetailData(slug, locale);
  if (!data) return {};
  return {
    title: data.destination.name,
    description: data.destination.tagline,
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

  const [t, data] = await Promise.all([
    getTranslations("destinations"),
    getDestinationDetailData(slug, locale as AppLocale),
  ]);

  if (!data) notFound();
  const { destination, packages } = data;
  const activeSchedulePkgIds = await getActiveSchedulePackageIds(
    packages.map((pkg) => pkg.id),
  );

  return (
    <main>
      <div className="page-header page-header-clean">
        <div className="container">
          <h1>{destination.name}</h1>
          <p>{destination.tagline}</p>
        </div>
      </div>

      <section className="section section-surface section-tight-top">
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
            <p className="lead-copy">{destination.description}</p>
          </div>
          <aside className="surface-panel surface-mint" data-reveal="">
            <h2 className="panel-heading-sm">{t("highlights")}</h2>
            <ul className="highlight-check-list">
              {destination.highlights.map((h) => (
                <li key={h}>
                  <span className="highlight-check-mark" aria-hidden="true">
                    ✓
                  </span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      <section className="section section-mint">
        <div className="container">
          <div className="section-header" data-reveal="">
            <h2>{t("packagesInRegion", { name: destination.name })}</h2>
          </div>
          {packages.length === 0 ? (
            <div className="surface-panel empty-state-card">
              <h3 className="panel-heading-sm">{t("noPackagesTitle")}</h3>
              <p className="muted-copy">{t("noPackagesYet")}</p>
              <div>
                <Link href="/packages" className="btn btn-secondary btn-sm">
                  {t("browseAllPackages")}
                </Link>
              </div>
            </div>
          ) : (
            <div className="card-grid">
              {packages.map((pkg) => (
                <PackageCard
                  key={pkg.id}
                  pkg={pkg}
                  hasActiveSchedule={
                    activeSchedulePkgIds ? activeSchedulePkgIds.has(pkg.id) : true
                  }
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
