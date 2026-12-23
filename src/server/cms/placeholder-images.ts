import type { CmsImage } from "@/server/cms/types";

export const PLACEHOLDER_IMAGE_WIDTH = 1200;
export const PLACEHOLDER_IMAGE_HEIGHT = 750;

export const SEED_SVG_TO_PLACEHOLDER_PATH = {
  "dest-east-java.svg": "/images/placeholders/dest-east-java.jpg",
  "dest-komodo.svg": "/images/placeholders/dest-komodo.jpg",
  "dest-bali.svg": "/images/placeholders/dest-bali.jpg",
  "dest-raja-ampat.svg": "/images/placeholders/dest-raja-ampat.jpg",
  "pkg-bromo.svg": "/images/placeholders/pkg-bromo.jpg",
  "pkg-ijen.svg": "/images/placeholders/pkg-ijen.jpg",
  "pkg-komodo.svg": "/images/placeholders/pkg-komodo.jpg",
  "pkg-bali.svg": "/images/placeholders/pkg-bali.jpg",
  "pkg-raja.svg": "/images/placeholders/pkg-raja.jpg",
  "post-packing.svg": "/images/placeholders/post-packing.jpg",
  "post-seasonal.svg": "/images/placeholders/post-seasonal.jpg",
} as const;

export type PlaceholderSeedKey = keyof typeof SEED_SVG_TO_PLACEHOLDER_PATH;

const SEED_ASSET_PATH_RE = /\/assets\/seed\/([a-z0-9-]+\.svg)(?:[?#].*)?$/i;

/**
 * Replaces the WordPress plugin's built-in abstract `assets/seed/*.svg` placeholders with
 * curated local photographic placeholders under `public/images/placeholders/`.
 * Any real image uploaded in WordPress Media Library (or custom URL) passes through untouched.
 */
export function resolveSeedPlaceholderImageUrl(rawUrl: string): string {
  const match = rawUrl.trim().match(SEED_ASSET_PATH_RE);
  if (!match) return rawUrl;
  const filename = match[1]?.toLowerCase() as PlaceholderSeedKey | undefined;
  if (!filename) return rawUrl;
  return SEED_SVG_TO_PLACEHOLDER_PATH[filename] ?? rawUrl;
}

export function placeholderCmsImage(seedKey: PlaceholderSeedKey, alt: string): CmsImage {
  return {
    url: SEED_SVG_TO_PLACEHOLDER_PATH[seedKey],
    alt,
    width: PLACEHOLDER_IMAGE_WIDTH,
    height: PLACEHOLDER_IMAGE_HEIGHT,
  };
}
