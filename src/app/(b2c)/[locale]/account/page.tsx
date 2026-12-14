import { hasLocale } from "next-intl";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerAuthPanel } from "@/components/b2c/CustomerAuthPanel";
import { CustomerDashboardView } from "@/components/b2c/CustomerDashboardView";
import { routing, type AppLocale } from "@/i18n/routing";
import { getCustomerDashboardForCurrentRequest } from "@/server/services/customer-account-service";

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
    return (
      <main>
        <CustomerAuthPanel />
      </main>
    );
  }

  return (
    <main>
      <section className="section">
        <div className="container">
          <CustomerDashboardView dashboard={dashboard} locale={appLocale} />
        </div>
      </section>
    </main>
  );
}
