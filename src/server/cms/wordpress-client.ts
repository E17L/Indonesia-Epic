import "server-only";
import { z } from "zod";
import { DEFAULT_LOCALE, type AppLocale } from "@/i18n/routing";
import { cmsTags } from "@/server/cms/cache-tags";
import {
  getFallbackBlogPosts,
  getFallbackDestinations,
  getFallbackPackages,
  getFallbackPromotions,
} from "@/server/cms/fallback-content";
import { resolveSeedPlaceholderImageUrl } from "@/server/cms/placeholder-images";
import { sanitizeCmsHtml } from "@/server/cms/sanitize-html";
import type { CmsBlogPost, CmsDestination, CmsPromotion, CmsTourPackage } from "@/server/cms/types";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";

const STALE_IF_ERROR_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6_000;

interface CachedSnapshot<T> {
  value: T;
  storedAt: number;
}

const lastKnownGood = new Map<string, CachedSnapshot<unknown>>();

const wpImageSchema = z.object({
  url: z.string().min(1).transform(resolveSeedPlaceholderImageUrl),
  alt: z.string().default(""),
  width: z.number().int().positive().default(1200),
  height: z.number().int().positive().default(750),
});

const wpDestinationSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  name: z.string(),
  region: z.string().default("Indonesia"),
  tagline: z.string().default(""),
  description: z.string().default(""),
  highlights: z.array(z.string()).default([]),
  heroImage: wpImageSchema,
});

const wpItineraryDaySchema = z.object({
  dayNumber: z.number().int().positive(),
  title: z.string(),
  summary: z.string(),
  meals: z.string().default("-"),
  accommodation: z.string().nullable().default(null),
});

const wpTourPackageSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "published", "archived"]),
  title: z.string(),
  destinationSlug: z.string(),
  destinationName: z.string(),
  durationDays: z.number().int().positive(),
  durationNights: z.number().int().nonnegative(),
  summary: z.string(),
  description: z.string(),
  meetingPoint: z.string().default(""),
  inclusions: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  itinerary: z.array(wpItineraryDaySchema).default([]),
  heroImage: wpImageSchema,
  gallery: z.array(wpImageSchema).default([]),
});

const wpBlogPostSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  title: z.string(),
  excerpt: z.string(),
  contentHtml: z.string(),
  category: z.string().default("Journal"),
  authorName: z.string().default("Editorial Team"),
  publishedAt: z.string(),
  readingMinutes: z.number().int().positive().default(4),
  coverImage: wpImageSchema,
});

function sanitizePromotionHref(raw: unknown): string {
  if (typeof raw !== "string") return "/packages";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/packages";
  return trimmed;
}

const wpPromotionSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  eyebrow: z.string().default("Offer"),
  highlightLabel: z.string().default(""),
  title: z.string(),
  summary: z.string().default(""),
  validUntilLabel: z.string().default(""),
  ctaLabel: z.string().default("Explore"),
  href: z.preprocess(sanitizePromotionHref, z.string()),
  tone: z.enum(["brand", "mint", "warm"]).default("brand"),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
});

interface GraphQlOptions<T> {
  cacheKey: string;
  query: string;
  variables: Record<string, unknown>;
  tags: string[];
  revalidateSeconds?: number;
  parse: (data: unknown) => T;
}

async function fetchWpGraphQl<T>(opts: GraphQlOptions<T>): Promise<T> {
  const env = serverEnv();
  if (!env.WORDPRESS_GRAPHQL_URL) {
    throw new Error("WORDPRESS_GRAPHQL_URL is not set");
  }
  const revalidate = opts.revalidateSeconds ?? env.WORDPRESS_ISR_REVALIDATE_SECONDS;

  try {
    const response = await fetch(env.WORDPRESS_GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: opts.query, variables: opts.variables }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate, tags: [cmsTags.all(), ...opts.tags] },
    });
    if (!response.ok) {
      throw new Error(`WPGraphQL HTTP ${response.status}`);
    }
    const json = (await response.json()) as { data?: unknown; errors?: Array<{ message?: string }> };
    if (json.errors?.length) {
      throw new Error(`WPGraphQL error: ${json.errors[0]?.message ?? "unknown"}`);
    }
    const parsed = opts.parse(json.data);
    lastKnownGood.set(opts.cacheKey, { value: parsed, storedAt: Date.now() });
    return parsed;
  } catch (err) {
    const stale = lastKnownGood.get(opts.cacheKey) as CachedSnapshot<T> | undefined;
    if (stale && Date.now() - stale.storedAt <= STALE_IF_ERROR_MS) {
      logger.warn("cms.wpgraphql_stale_fallback", { cacheKey: opts.cacheKey, err });
      return stale.value;
    }
    throw err;
  }
}

function isLiveCmsConfigured(): boolean {
  return Boolean(serverEnv().WORDPRESS_GRAPHQL_URL);
}

const DESTINATIONS_QUERY = /* GraphQL */ `
  query ListDestinations($locale: String!) {
    destinations(where: { language: $locale }) {
      nodes {
        id: databaseId
        slug
        status
        name: title
        region
        tagline
        description
        highlights
        heroImage {
          url
          alt
          width
          height
        }
      }
    }
  }
`;

const PACKAGES_QUERY = /* GraphQL */ `
  query ListTourPackages($locale: String!) {
    tourPackages(where: { language: $locale }) {
      nodes {
        id: databaseId
        slug
        status
        title
        destinationSlug
        destinationName
        durationDays
        durationNights
        summary
        description
        meetingPoint
        inclusions
        exclusions
        itinerary {
          dayNumber
          title
          summary
          meals
          accommodation
        }
        heroImage {
          url
          alt
          width
          height
        }
        gallery {
          url
          alt
          width
          height
        }
      }
    }
  }
`;

const POSTS_QUERY = /* GraphQL */ `
  query ListBlogPosts($locale: String!) {
    posts(where: { language: $locale }) {
      nodes {
        id: databaseId
        slug
        status
        title
        excerpt
        contentHtml: content
        category
        authorName
        publishedAt: dateGmt
        readingMinutes
        coverImage {
          url
          alt
          width
          height
        }
      }
    }
  }
`;

const PROMOTIONS_QUERY = /* GraphQL */ `
  query ListPromotions($locale: String!) {
    promotions(where: { language: $locale }) {
      nodes {
        id: databaseId
        slug
        status
        eyebrow
        highlightLabel
        title
        summary
        validUntilLabel
        ctaLabel
        href
        tone
        startsAt
        endsAt
      }
    }
  }
`;

function normalizeWpStatus(status: unknown): unknown {
  if (typeof status !== "string") return status;
  const s = status.trim().toLowerCase();
  if (s === "publish" || s === "published") return "published";
  if (s === "trash" || s === "private" || s === "archived") return "archived";
  if (s === "draft" || s === "pending" || s === "future" || s === "auto-draft") return "draft";
  return status;
}

function coerceNodes(data: unknown, field: string): unknown[] {
  const root = data as Record<string, { nodes?: unknown[] } | undefined> | null;
  const nodes = root?.[field]?.nodes;
  if (!Array.isArray(nodes)) return [];
  return nodes.map((n) => {
    const obj = n as Record<string, unknown>;
    return {
      ...obj,
      id: typeof obj.id === "number" ? String(obj.id) : obj.id,
      ...(obj.status !== undefined ? { status: normalizeWpStatus(obj.status) } : {}),
    };
  });
}

/** Lists published destinations for the public storefront. */
export async function listPublishedDestinations(locale: AppLocale = DEFAULT_LOCALE): Promise<CmsDestination[]> {
  const all = isLiveCmsConfigured()
    ? await fetchWpGraphQl({
        cacheKey: `destinations:${locale}`,
        query: DESTINATIONS_QUERY,
        variables: { locale },
        tags: [cmsTags.destinations()],
        parse: (data) => z.array(wpDestinationSchema).parse(coerceNodes(data, "destinations")).map((d) => ({ ...d, locale })),
      })
    : getFallbackDestinations(locale);

  return all.filter((d) => d.status === "published");
}

export async function getPublishedDestinationBySlug(
  slug: string,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<CmsDestination | null> {
  const list = await listPublishedDestinations(locale);
  return list.find((d) => d.slug === slug) ?? null;
}

async function fetchPackagesForLocale(
  locale: AppLocale,
  extraTags: string[] = [],
  revalidateSeconds?: number,
): Promise<CmsTourPackage[]> {
  return fetchWpGraphQl({
    cacheKey: `packages:${locale}`,
    query: PACKAGES_QUERY,
    variables: { locale },
    tags: [cmsTags.packages(), ...extraTags],
    revalidateSeconds,
    parse: (data) => z.array(wpTourPackageSchema).parse(coerceNodes(data, "tourPackages")).map((p) => ({ ...p, locale })),
  });
}

async function loadAllPackages(locale: AppLocale, extraTags: string[] = [], revalidateSeconds?: number): Promise<CmsTourPackage[]> {
  if (!isLiveCmsConfigured()) {
    return getFallbackPackages(locale);
  }
  if (locale === DEFAULT_LOCALE) {
    return fetchPackagesForLocale(locale, extraTags, revalidateSeconds);
  }

  // Headless WordPress stores EN and localized translations as separate posts sharing a canonical
  // `slug` (`ie_slug`), while Supabase `tour_schedules.wp_package_id` binds to the canonical EN ID.
  // Align each localized package's `id` with its published canonical EN counterpart so availability
  // lookups and localized checkouts resolve seamlessly.
  const [localized, canonical] = await Promise.all([
    fetchPackagesForLocale(locale, extraTags, revalidateSeconds),
    fetchPackagesForLocale(DEFAULT_LOCALE, extraTags, revalidateSeconds),
  ]);
  const canonicalIdBySlug = new Map(
    canonical.filter((p) => p.status === "published").map((p) => [p.slug, p.id]),
  );
  return localized.map((p) => ({
    ...p,
    id: canonicalIdBySlug.get(p.slug) ?? p.id,
  }));
}

/** Lists strictly `published` tour packages (BR-1). */
export async function listPublishedPackages(
  locale: AppLocale = DEFAULT_LOCALE,
  filter?: { destinationSlug?: string },
): Promise<CmsTourPackage[]> {
  const all = await loadAllPackages(locale);
  return all.filter(
    (p) => p.status === "published" && (!filter?.destinationSlug || p.destinationSlug === filter.destinationSlug),
  );
}

/** Fetches a single `published` package by slug; returns `null` for `draft`, `archived`, or missing slugs (BR-1). */
export async function getPublishedPackageBySlug(
  slug: string,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<CmsTourPackage | null> {
  const all = await loadAllPackages(locale, [cmsTags.packageSlug(slug)]);
  const found = all.find((p) => p.slug === slug);
  return found?.status === "published" ? found : null;
}

/**
 * Verifies at checkout time that `wpPackageId` is currently `published` in WordPress
 * and returns its immutable snapshot metadata (FR-14, BR-1, R7).
 */
export async function verifyPackagePublished(
  wpPackageId: string,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<{ id: string; slug: string; title: string } | null> {
  const all = await loadAllPackages(locale, [cmsTags.packageId(wpPackageId)], 60);
  const found = all.find((p) => p.id === wpPackageId);
  if (!found || found.status !== "published") return null;
  return { id: found.id, slug: found.slug, title: found.title };
}

/** Lists published blog posts with sanitized HTML content. */
export async function listPublishedBlogPosts(locale: AppLocale = DEFAULT_LOCALE): Promise<CmsBlogPost[]> {
  const all = isLiveCmsConfigured()
    ? await fetchWpGraphQl({
        cacheKey: `posts:${locale}`,
        query: POSTS_QUERY,
        variables: { locale },
        tags: [cmsTags.posts()],
        parse: (data) => z.array(wpBlogPostSchema).parse(coerceNodes(data, "posts")).map((p) => ({ ...p, locale })),
      })
    : getFallbackBlogPosts(locale);

  return all
    .filter((p) => p.status === "published")
    .map((p) => ({ ...p, contentHtml: sanitizeCmsHtml(p.contentHtml) }));
}

export async function getPublishedBlogPostBySlug(
  slug: string,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<CmsBlogPost | null> {
  const posts = await listPublishedBlogPosts(locale);
  return posts.find((p) => p.slug === slug) ?? null;
}

function isPromotionOngoing(promo: CmsPromotion, nowMs: number): boolean {
  if (promo.startsAt) {
    const startMs = Date.parse(promo.startsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (promo.endsAt) {
    const endMs = Date.parse(promo.endsAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  return true;
}

/**
 * Lists currently ongoing `published` promotions editable via Headless WordPress (`WPGraphQL`).
 * Automatically filters out `draft`/`archived` entries and promotions outside `[startsAt, endsAt]`.
 * Gracefully degrades to `[]` if the connected WordPress schema does not expose `promotions` yet
 * so live destinations, tour packages, and blog posts remain unaffected.
 */
export async function listPublishedPromotions(
  locale: AppLocale = DEFAULT_LOCALE,
  opts?: { nowMs?: number },
): Promise<CmsPromotion[]> {
  let all: CmsPromotion[];
  if (isLiveCmsConfigured()) {
    try {
      all = await fetchWpGraphQl({
        cacheKey: `promotions:${locale}`,
        query: PROMOTIONS_QUERY,
        variables: { locale },
        tags: [cmsTags.promotions()],
        parse: (data) =>
          z
            .array(wpPromotionSchema)
            .parse(coerceNodes(data, "promotions"))
            .map((p) => ({ ...p, locale })),
      });
    } catch (err) {
      logger.warn("cms.wpgraphql_promotions_unavailable", { locale, err });
      all = [];
    }
  } else {
    all = getFallbackPromotions(locale);
  }

  const nowMs = opts?.nowMs ?? Date.now();
  return all.filter((p) => p.status === "published" && isPromotionOngoing(p, nowMs));
}

/** Test helper to clear the in-memory stale-if-error cache between test cases. */
export function clearCmsSnapshotCache(): void {
  lastKnownGood.clear();
}
