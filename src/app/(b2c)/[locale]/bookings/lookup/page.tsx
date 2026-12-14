import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { BookingLookupForm } from "@/components/b2c/BookingLookupForm";
import { routing, type AppLocale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

export default async function GuestBookingLookupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  return (
    <main>
      <BookingLookupForm locale={locale as AppLocale} />
    </main>
  );
}
