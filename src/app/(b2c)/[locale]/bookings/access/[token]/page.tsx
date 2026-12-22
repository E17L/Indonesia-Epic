import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingDetailView } from "@/components/b2c/BookingDetailView";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getBookingDetailByMagicTokenForCurrentRequest } from "@/server/services/guest-booking-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function GuestMagicLinkBookingPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const appLocale = locale as AppLocale;
  const [t, booking] = await Promise.all([
    getTranslations("bookingAccess"),
    getBookingDetailByMagicTokenForCurrentRequest(token),
  ]);

  return (
    <main>
      <div className="page-header page-header-clean">
        <div className="container">
          <p className="back-link-row">
            <Link href="/bookings/lookup" className="section-link">
              ← {t("findAnotherBooking")}
            </Link>
          </p>
          <h1>{t("pageTitle")}</h1>
        </div>
      </div>

      <section className="section section-surface section-tight-top">
        <div className="container">
          {!booking ? (
            <div className="surface-panel form-stack prose">
              <span className="badge badge-sold">404</span>
              <h2 className="panel-heading">{t("invalidLinkTitle")}</h2>
              <p className="muted-copy">{t("invalidLinkBody")}</p>
              <div>
                <Link href="/bookings/lookup" className="btn btn-primary">
                  {t("requestNewLink")}
                </Link>
              </div>
            </div>
          ) : (
            <BookingDetailView
              initialBooking={booking}
              locale={appLocale}
              accessToken={token}
            />
          )}
        </div>
      </section>
    </main>
  );
}
