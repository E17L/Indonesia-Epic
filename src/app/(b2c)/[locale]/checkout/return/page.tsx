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
      <section className="section section-surface">
        <div className="container return-center">
          <div className="surface-panel return-card form-stack">
            <span className="hero-accent-rule" aria-hidden="true" />
            <h1 className="return-heading">{t("returnTitle")}</h1>
            <p className="muted-copy">{t("returnBody")}</p>
            {safeRef ? (
              <div className="return-ref-box">
                <span className="return-ref-label">{t("returnReference")}</span>
                <code className="mono-code">{safeRef}</code>
              </div>
            ) : null}
            <Link href="/bookings/lookup" className="btn btn-primary btn-full">
              {t("findYourBooking")}
            </Link>
            <Link href="/packages" className="section-link">
              {t("backToPackages")} →
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
