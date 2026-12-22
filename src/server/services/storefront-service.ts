import "server-only";
import { routing, type AppLocale } from "@/i18n/routing";
import { formatLongDate } from "@/lib/formatters";
import type { CmsBlogPost, CmsDestination, CmsPromotion, CmsTourPackage } from "@/server/cms/types";
import {
  getPublishedBlogPostBySlug,
  getPublishedDestinationBySlug,
  getPublishedPackageBySlug,
  listPublishedBlogPosts,
  listPublishedDestinations,
  listPublishedPackages,
  listPublishedPromotions,
} from "@/server/cms/wordpress-client";

const FEATURED_DESTINATIONS_LIMIT = 4;
const FEATURED_PACKAGES_LIMIT = 4;
const FEATURED_PROMOTIONS_LIMIT = 12;
const LATEST_POSTS_LIMIT = 3;

export interface HomePageData {
  featuredDestinations: CmsDestination[];
  featuredPackages: CmsTourPackage[];
  promotions: CmsPromotion[];
  latestPosts: CmsBlogPost[];
}

export interface DestinationDetailData {
  destination: CmsDestination;
  packages: CmsTourPackage[];
}

export interface BlogPostDetailData {
  post: CmsBlogPost;
  formattedPublishedDate: string;
}

export async function getHomePageData(locale: AppLocale): Promise<HomePageData> {
  const [destinations, packages, promotions, posts] = await Promise.all([
    listPublishedDestinations(locale),
    listPublishedPackages(locale),
    listPublishedPromotions(locale),
    listPublishedBlogPosts(locale),
  ]);

  return {
    featuredDestinations: destinations.slice(0, FEATURED_DESTINATIONS_LIMIT),
    featuredPackages: packages.slice(0, FEATURED_PACKAGES_LIMIT),
    promotions: promotions.slice(0, FEATURED_PROMOTIONS_LIMIT),
    latestPosts: posts.slice(0, LATEST_POSTS_LIMIT),
  };
}

export async function getDestinationsCatalogData(locale: AppLocale): Promise<CmsDestination[]> {
  return listPublishedDestinations(locale);
}

export async function getDestinationDetailData(
  slug: string,
  locale: AppLocale,
): Promise<DestinationDetailData | null> {
  const [destination, packages] = await Promise.all([
    getPublishedDestinationBySlug(slug, locale),
    listPublishedPackages(locale, { destinationSlug: slug }),
  ]);
  if (!destination) return null;
  return { destination, packages };
}

export async function getPackagesCatalogData(locale: AppLocale): Promise<CmsTourPackage[]> {
  return listPublishedPackages(locale);
}

export async function getPackageDetailData(
  slug: string,
  locale: AppLocale,
): Promise<CmsTourPackage | null> {
  return getPublishedPackageBySlug(slug, locale);
}

export async function getBlogCatalogData(locale: AppLocale): Promise<CmsBlogPost[]> {
  return listPublishedBlogPosts(locale);
}

export async function getBlogPostDetailData(
  slug: string,
  locale: AppLocale,
): Promise<BlogPostDetailData | null> {
  const post = await getPublishedBlogPostBySlug(slug, locale);
  if (!post) return null;
  return {
    post,
    formattedPublishedDate: formatLongDate(post.publishedAt, locale),
  };
}

export async function listLocalizedDestinationParams(): Promise<Array<{ locale: string; slug: string }>> {
  const out: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const items = await listPublishedDestinations(locale);
    for (const d of items) out.push({ locale, slug: d.slug });
  }
  return out;
}

export async function listLocalizedPackageParams(): Promise<Array<{ locale: string; slug: string }>> {
  const out: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const items = await listPublishedPackages(locale);
    for (const p of items) out.push({ locale, slug: p.slug });
  }
  return out;
}

export async function listLocalizedBlogParams(): Promise<Array<{ locale: string; slug: string }>> {
  const out: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const items = await listPublishedBlogPosts(locale);
    for (const p of items) out.push({ locale, slug: p.slug });
  }
  return out;
}
