import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BookingDetailView } from "@/components/b2c/BookingDetailView";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getCurrentSessionUser } from "@/server/services/auth-service";
import { getCustomerBookingDetailForCurrentRequest } from "@/server/services/customer-account-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function CustomerAccountBookingDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const session = await getCurrentSessionUser();
  if (!session || !session.isActive || session.role !== "customer") {
    redirect(`/${locale}/account`);
  }

  const appLocale = locale as AppLocale;
  const [t, booking] = await Promise.all([
    getTranslations("account"),
    getCustomerBookingDetailForCurrentRequest(id),
  ]);

  if (!booking) notFound();

  return (
    <main>
      <section className="section">
        <div className="container form-stack">
          <div>
            <Link href="/account" className="section-link">
              ← {t("backToAccount")}
            </Link>
          </div>
          <BookingDetailView initialBooking={booking} locale={appLocale} />
        </div>
      </section>
    </main>
  );
}
