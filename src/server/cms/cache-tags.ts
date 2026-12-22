import { SUPPORTED_LOCALES } from "@/i18n/routing";

export type RevalidateContentType = "package" | "destination" | "post" | "promotion" | "all";

export const cmsTags = {
  all: () => "cms:all",
  destinations: () => "cms:destinations",
  destination: (slug: string) => `cms:destination:${slug}`,
  packages: () => "cms:packages",
  packageSlug: (slug: string) => `cms:package:${slug}`,
  packageId: (wpId: string) => `cms:package-id:${wpId}`,
  posts: () => "cms:posts",
  postSlug: (slug: string) => `cms:post:${slug}`,
  promotions: () => "cms:promotions",
  promotionSlug: (slug: string) => `cms:promotion:${slug}`,
} as const;

export interface RevalidationPlan {
  tags: string[];
  paths: string[];
}

/**
 * Computes exact ISR cache tags and locale-prefixed storefront paths to purge
 * when WordPress publishes, updates, or archives editorial content (FR-01).
 */
export function buildRevalidationPlan(input: {
  contentType: RevalidateContentType;
  slug?: string | null;
  wpId?: string | null;
}): RevalidationPlan {
  const tags = new Set<string>();
  const paths = new Set<string>();
  const slug = input.slug?.trim() || null;
  const wpId = input.wpId?.trim() || null;

  if (input.contentType === "all") {
    tags.add(cmsTags.all());
    tags.add(cmsTags.destinations());
    tags.add(cmsTags.packages());
    tags.add(cmsTags.posts());
    tags.add(cmsTags.promotions());
    for (const locale of SUPPORTED_LOCALES) {
      paths.add(`/${locale}`);
      paths.add(`/${locale}/destinations`);
      paths.add(`/${locale}/packages`);
      paths.add(`/${locale}/blog`);
    }
    return { tags: [...tags], paths: [...paths] };
  }

  if (input.contentType === "destination") {
    tags.add(cmsTags.destinations());
    if (slug) tags.add(cmsTags.destination(slug));
    for (const locale of SUPPORTED_LOCALES) {
      paths.add(`/${locale}`);
      paths.add(`/${locale}/destinations`);
      if (slug) paths.add(`/${locale}/destinations/${slug}`);
    }
  } else if (input.contentType === "package") {
    tags.add(cmsTags.packages());
    if (slug) tags.add(cmsTags.packageSlug(slug));
    if (wpId) tags.add(cmsTags.packageId(wpId));
    for (const locale of SUPPORTED_LOCALES) {
      paths.add(`/${locale}`);
      paths.add(`/${locale}/packages`);
      if (slug) paths.add(`/${locale}/packages/${slug}`);
    }
  } else if (input.contentType === "post") {
    tags.add(cmsTags.posts());
    if (slug) tags.add(cmsTags.postSlug(slug));
    for (const locale of SUPPORTED_LOCALES) {
      paths.add(`/${locale}`);
      paths.add(`/${locale}/blog`);
      if (slug) paths.add(`/${locale}/blog/${slug}`);
    }
  } else if (input.contentType === "promotion") {
    tags.add(cmsTags.promotions());
    if (slug) tags.add(cmsTags.promotionSlug(slug));
    for (const locale of SUPPORTED_LOCALES) {
      paths.add(`/${locale}`);
    }
  }

  return { tags: [...tags], paths: [...paths] };
}
