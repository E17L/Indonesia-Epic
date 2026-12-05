import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackageCard } from "@/components/b2c/CatalogCards";
import { routing, type AppLocale } from "@/i18n/routing";
import { getPackagesCatalogData } from "@/server/services/storefront-service";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "packages" });
  return {
    title: t("title"),
    description: t("subtitle"),
    alternates: { languages: { en: "/en/packages", id: "/id/packages" } },
  };
}

export default async function PackagesCatalogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [t, packages] = await Promise.all([
    getTranslations("packages"),
    getPackagesCatalogData(locale as AppLocale),
  ]);

  return (
    <main>
      <div className="page-header">
        <div className="container">
          <h1>{t("title")}</h1>
          <p>{t("subtitle")}</p>
        </div>
      </div>

      <section className="section">
        <div className="container card-grid">
          {packages.map((pkg) => (
            <PackageCard key={pkg.id} pkg={pkg} />
          ))}
        </div>
      </section>
    </main>
  );
}
