import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DestinationCard } from "@/components/b2c/CatalogCards";
import { routing, type AppLocale } from "@/i18n/routing";
import { getDestinationsCatalogData } from "@/server/services/storefront-service";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "destinations" });
  return {
    title: t("title"),
    description: t("subtitle"),
    alternates: { languages: { en: "/en/destinations", id: "/id/destinations" } },
  };
}

export default async function DestinationsDirectoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [t, destinations] = await Promise.all([
    getTranslations("destinations"),
    getDestinationsCatalogData(locale as AppLocale),
  ]);

  return (
    <main>
      <div className="page-header page-header-clean">
        <div className="container">
          <h1>{t("title")}</h1>
        </div>
      </div>

      <section className="section section-surface section-tight-top">
        <div className="container card-grid">
          {destinations.map((d) => (
            <DestinationCard key={d.id} destination={d} />
          ))}
        </div>
      </section>
    </main>
  );
}
