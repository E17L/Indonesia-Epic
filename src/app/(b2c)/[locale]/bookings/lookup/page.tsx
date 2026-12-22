import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { BookingLookupForm } from "@/components/b2c/BookingLookupForm";
import { routing, type AppLocale } from "@/i18n/routing";
import { getDestinationsCatalogData } from "@/server/services/storefront-service";

export const dynamic = "force-dynamic";

export default async function GuestBookingLookupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const appLocale = locale as AppLocale;
  const destinations = await getDestinationsCatalogData(appLocale);
  const featuredDest =
    destinations.find((d) => d.slug.includes("komodo") || d.slug.includes("labuan")) ??
    destinations[destinations.length - 1] ??
    null;

  return (
    <main>
      <BookingLookupForm
        locale={appLocale}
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
