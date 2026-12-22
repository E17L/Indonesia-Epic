import type { AppLocale } from "@/i18n/routing";

/**
 * Editorial models sourced from Headless WordPress (FR-01, FR-02).
 * Boundary invariant (SYSTEM_ARCHITECTURE.md §2): these types NEVER carry
 * seat capacities, departure schedules, transactional prices, or B2B net rates.
 */
export type CmsPublicationStatus = "draft" | "published" | "archived";

export interface CmsImage {
  url: string;
  alt: string;
  width: number;
  height: number;
}

export interface CmsDestination {
  id: string;
  slug: string;
  locale: AppLocale;
  status: CmsPublicationStatus;
  name: string;
  region: string;
  tagline: string;
  description: string;
  highlights: string[];
  heroImage: CmsImage;
}

export interface CmsItineraryDay {
  dayNumber: number;
  title: string;
  summary: string;
  meals: string;
  accommodation: string | null;
}

export interface CmsTourPackage {
  /** Matches `tour_schedules.wp_package_id` and `bookings.wp_package_id`. */
  id: string;
  /** Matches `tour_schedules.package_slug`. */
  slug: string;
  locale: AppLocale;
  status: CmsPublicationStatus;
  title: string;
  destinationSlug: string;
  destinationName: string;
  durationDays: number;
  durationNights: number;
  summary: string;
  description: string;
  meetingPoint: string;
  inclusions: string[];
  exclusions: string[];
  itinerary: CmsItineraryDay[];
  heroImage: CmsImage;
  gallery: CmsImage[];
}

export interface CmsBlogPost {
  id: string;
  slug: string;
  locale: AppLocale;
  status: CmsPublicationStatus;
  title: string;
  excerpt: string;
  /** Sanitized editorial HTML body. */
  contentHtml: string;
  category: string;
  authorName: string;
  publishedAt: string;
  readingMinutes: number;
  coverImage: CmsImage;
}

export type CmsPromotionTone = "brand" | "mint" | "warm";

export interface CmsPromotion {
  id: string;
  slug: string;
  locale: AppLocale;
  status: CmsPublicationStatus;
  eyebrow: string;
  highlightLabel: string;
  title: string;
  summary: string;
  validUntilLabel: string;
  ctaLabel: string;
  href: string;
  tone: CmsPromotionTone;
  /** Optional ISO-8601 window bounds controlled by CMS editors for ongoing promos. */
  startsAt?: string | null;
  endsAt?: string | null;
}
