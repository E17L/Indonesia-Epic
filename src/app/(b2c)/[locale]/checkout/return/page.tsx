import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { BOOKING_REFERENCE_PATTERN } from "@/server/domain/booking-reference";

export const dynamic = "force-dynamic";

/**
 * Post-DOKU browser return view (`FR-15`, `BR-9`).
 * Security invariant: this page NEVER mutates payment or booking records based on
 * URL query parameters — settlement is confirmed exclusively by `/api/webhooks/doku`.
 */
export default async function B2cCheckoutReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [t, query] = await Promise.all([getTranslations("checkout"), searchParams]);
  const safeRef =
    query.ref && BOOKING_REFERENCE_PATTERN.test(query.ref.trim()) ? query.ref.trim() : null;

  return (
    <main>
      <section className="section">
        <div className="container prose">
          <div className="surface-panel form-stack">
            <span className="badge badge-brand">DOKU Checkout</span>
            <h1 className="panel-heading">{t("returnTitle")}</h1>
            {safeRef ? (
              <p className="lead-copy">
                <strong>{t("returnReference")}:</strong>{" "}
                <code className="mono-code">{safeRef}</code>
              </p>
            ) : null}
            <p>{t("returnBody")}</p>
            <p className="panel-note">{t("returnSecurityNote")}</p>
            <div>
              <Link href="/packages" className="btn btn-primary">
                {t("backToPackages")}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
