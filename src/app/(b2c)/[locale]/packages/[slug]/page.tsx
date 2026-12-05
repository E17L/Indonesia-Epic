import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScheduleAvailabilityPanel } from "@/components/b2c/ScheduleAvailabilityPanel";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getPublishedPackageBySlug, listPublishedPackages } from "@/server/cms/wordpress-client";

export const revalidate = 3600;

export async function generateStaticParams() {
  const items: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const packages = await listPublishedPackages(locale);
    for (const p of packages) {
      items.push({ locale, slug: p.slug });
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
  const pkg = await getPublishedPackageBySlug(slug, locale);
  if (!pkg) return {};
  return {
    title: pkg.title,
    description: pkg.summary,
    alternates: {
      languages: { en: `/en/packages/${slug}`, id: `/id/packages/${slug}` },
    },
  };
}

export default async function PackageDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const appLocale = locale as AppLocale;
  const [t, pkg] = await Promise.all([
    getTranslations("packages"),
    getPublishedPackageBySlug(slug, appLocale),
  ]);

  if (!pkg) notFound();

  return (
    <main>
      <div className="page-header">
        <div className="container">
          <div className="badge-row">
            <span className="badge badge-brand">
              {t("duration", { days: pkg.durationDays, nights: pkg.durationNights })}
            </span>
            <Link href={`/destinations/${pkg.destinationSlug}`} className="badge">
              {pkg.destinationName}
            </Link>
          </div>
          <h1>{pkg.title}</h1>
          <p>{pkg.summary}</p>
        </div>
      </div>

      <section className="section">
        <div className="container detail-grid">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pkg.heroImage.url}
              alt={pkg.heroImage.alt}
              width={pkg.heroImage.width}
              height={pkg.heroImage.height}
              className="detail-hero-img"
            />

            <div className="surface-panel" style={{ marginBottom: "1.5rem" }}>
              <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>{t("overview")}</h2>
              <p>{pkg.description}</p>
              {pkg.meetingPoint ? (
                <p style={{ marginBottom: 0, fontSize: "0.93rem", color: "var(--ink-muted)" }}>
                  <strong>{t("meetingPoint")}:</strong> {pkg.meetingPoint}
                </p>
              ) : null}
            </div>

            <div className="surface-panel" style={{ marginBottom: "1.5rem" }}>
              <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>{t("itinerary")}</h2>
              <ol className="itinerary-list">
                {pkg.itinerary.map((day) => (
                  <li key={day.dayNumber} className="itinerary-item">
                    <span className="badge badge-brand">{t("dayLabel", { day: day.dayNumber })}</span>
                    <h3>{day.title}</h3>
                    <p style={{ margin: 0 }}>{day.summary}</p>
                    <div className="itinerary-meta">
                      <span>
                        <strong>{t("meals")}:</strong> {day.meals}
                      </span>
                      {day.accommodation ? (
                        <span>
                          {" · "}
                          <strong>{t("stay")}:</strong> {day.accommodation}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="card-grid">
              <div className="surface-panel">
                <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>{t("inclusions")}</h2>
                <ul className="check-list">
                  {pkg.inclusions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="surface-panel">
                <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>{t("exclusions")}</h2>
                <ul className="check-list">
                  {pkg.exclusions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <ScheduleAvailabilityPanel slug={pkg.slug} locale={appLocale} />
        </div>
      </section>
    </main>
  );
}
