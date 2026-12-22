import { hasLocale } from "next-intl";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerAuthPanel } from "@/components/b2c/CustomerAuthPanel";
import { CustomerDashboardView } from "@/components/b2c/CustomerDashboardView";
import { routing, type AppLocale } from "@/i18n/routing";
import { getCustomerDashboardForCurrentRequest } from "@/server/services/customer-account-service";
import { getDestinationsCatalogData } from "@/server/services/storefront-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function CustomerAccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const appLocale = locale as AppLocale;
  const dashboard = await getCustomerDashboardForCurrentRequest();

  if (!dashboard) {
    const destinations = await getDestinationsCatalogData(appLocale);
    const featuredDest =
      destinations.find((d) => d.slug.includes("java") || d.slug.includes("bromo")) ??
      destinations[0] ??
      null;

    return (
      <main>
        <CustomerAuthPanel
          editorialPhoto={
            featuredDest
              ? {
                  url: featuredDest.heroImage.url,
                  alt: featuredDest.heroImage.alt,
                  width: featuredDest.heroImage.width,
                  height: featuredDest.heroImage.height,
                  caption: `${featuredDest.name}, ${featuredDest.region}`,
                }
              : null
          }
        />
      </main>
    );
  }

  return (
    <main>
      <section className="section section-surface">
        <div className="container">
          <CustomerDashboardView dashboard={dashboard} locale={appLocale} />
        </div>
      </section>
    </main>
  );
}
