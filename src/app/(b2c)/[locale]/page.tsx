import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogPostCard, PackageCard } from "@/components/b2c/CatalogCards";
import { HomeDestinationsBento } from "@/components/b2c/HomeDestinationsBento";
import { HomeHeroShowcase, type HeroSlide } from "@/components/b2c/HomeHeroShowcase";
import { NewsletterSection } from "@/components/b2c/NewsletterSection";
import { PromotionsSection } from "@/components/b2c/PromotionsSection";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getActiveSchedulePackageIds } from "@/server/services/public-schedule-service";
import { getHomePageData } from "@/server/services/storefront-service";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    title: t("heroTitle"),
    description: t("heroSubtitle"),
    alternates: {
      languages: { en: "/en", id: "/id" },
    },
  };
}

const PREFERRED_HERO_SLUGS = [
  "east-java-volcanoes",
  "raja-ampat",
  "bali-nusa-penida",
  "komodo-flores",
];

function buildHeroSlides(data: Awaited<ReturnType<typeof getHomePageData>>): HeroSlide[] {
  const seenUrls = new Set<string>();
  const slides: HeroSlide[] = [];

  // Open on the dramatic volcanic sunrise hero (East Java), with Raja Ampat & Bali queued next
  const orderedDestinations = [...data.featuredDestinations].sort((a, b) => {
    const idxA = PREFERRED_HERO_SLUGS.indexOf(a.slug);
    const idxB = PREFERRED_HERO_SLUGS.indexOf(b.slug);
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });

  for (const dest of orderedDestinations) {
    if (seenUrls.has(dest.heroImage.url)) continue;
    seenUrls.add(dest.heroImage.url);
    slides.push({
      id: `dest-${dest.id}`,
      url: dest.heroImage.url,
      alt: dest.heroImage.alt,
      width: dest.heroImage.width,
      height: dest.heroImage.height,
      caption: dest.name,
    });
  }

  for (const pkg of data.featuredPackages) {
    if (seenUrls.has(pkg.heroImage.url)) continue;
    seenUrls.add(pkg.heroImage.url);
    slides.push({
      id: `pkg-${pkg.id}`,
      url: pkg.heroImage.url,
      alt: pkg.heroImage.alt,
      width: pkg.heroImage.width,
      height: pkg.heroImage.height,
      caption: pkg.destinationName,
    });
  }

  return slides;
}

export default async function StorefrontHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [t, data] = await Promise.all([
    getTranslations("home"),
    getHomePageData(locale as AppLocale),
  ]);

  const activeSchedulePkgIds = await getActiveSchedulePackageIds(
    data.featuredPackages.map((pkg) => pkg.id),
  );
  const heroSlides = buildHeroSlides(data);

  const [featuredPackage, ...secondaryPackages] = data.featuredPackages;
  const [primaryPost, ...secondaryPosts] = data.latestPosts;

  const isPkgAvailable = (pkgId: string) =>
    activeSchedulePkgIds ? activeSchedulePkgIds.has(pkgId) : true;

  return (
    <main>
      <HomeHeroShowcase
        slides={heroSlides}
        title={t("heroTitle")}
        subtitle={t("heroSubtitle")}
        primaryCtaLabel={t("browsePackages")}
        secondaryCtaLabel={t("exploreDestinations")}
      />

      <PromotionsSection promotions={data.promotions} />

      <HomeDestinationsBento destinations={data.featuredDestinations} />

      <section className="section section-atlas-periwinkle">
        <div className="container form-stack">
          <div className="section-header" data-reveal="">
            <h2 className="heading-navy">{t("featuredPackages")}</h2>
            <Link href="/packages" className="section-link">
              {t("viewAllPackages")}{" "}
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>

          {featuredPackage ? (
            <PackageCard
              pkg={featuredPackage}
              variant="featured"
              hasActiveSchedule={isPkgAvailable(featuredPackage.id)}
            />
          ) : null}

          {secondaryPackages.length > 0 ? (
            <div className="compact-two-col">
              {secondaryPackages.slice(0, 2).map((p) => (
                <PackageCard
                  key={p.id}
                  pkg={p}
                  variant="compact"
                  hasActiveSchedule={isPkgAvailable(p.id)}
                />
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="section section-atlas-gallery">
        <div className="container">
          <div className="section-header" data-reveal="">
            <h2 className="heading-navy">{t("latestJournal")}</h2>
            <Link href="/blog" className="section-link">
              {t("readJournal")}{" "}
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>

          <div className="journal-bento-grid">
            {primaryPost ? <BlogPostCard post={primaryPost} variant="overlay" /> : null}
            {secondaryPosts.length > 0 ? (
              <div className="journal-bento-stack">
                {secondaryPosts.slice(0, 2).map((post) => (
                  <BlogPostCard key={post.id} post={post} variant="compact" />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <NewsletterSection locale={locale as AppLocale} source="storefront_home" />
    </main>
  );
}
