import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/b2c/CheckoutForm";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getB2cCheckoutPageData } from "@/server/services/checkout-service";

export const dynamic = "force-dynamic";

export default async function B2cCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ packageSlug?: string; scheduleId?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const appLocale = locale as AppLocale;
  const query = await searchParams;
  const [t, checkoutData] = await Promise.all([
    getTranslations("checkout"),
    getB2cCheckoutPageData(appLocale, query.packageSlug ?? null, query.scheduleId ?? null),
  ]);

  return (
    <main>
      <div className="page-header page-header-clean">
        <div className="container">
          {checkoutData ? (
            <p className="back-link-row">
              <Link href={`/packages/${checkoutData.packageSlug}`} className="section-link">
                ← {t("backToPackage")}
              </Link>
            </p>
          ) : null}
          <h1>{t("title")}</h1>
        </div>
      </div>

      <section className="section section-surface section-tight-top">
        <div className="container">
          {!checkoutData ? (
            <div className="surface-panel form-stack">
              <h2 className="panel-heading">{t("unavailableTitle")}</h2>
              <p className="muted-copy">{t("unavailableBody")}</p>
              <div>
                <Link href="/packages" className="btn btn-primary">
                  {t("backToPackages")}
                </Link>
              </div>
            </div>
          ) : (
            <CheckoutForm context={checkoutData} locale={appLocale} />
          )}
        </div>
      </section>
    </main>
  );
}
