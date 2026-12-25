import { existsSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getOffersLayoutMode } from "@/lib/offers-layout";
import { buildRevalidationPlan } from "@/server/cms/cache-tags";
import {
  resolveSeedPlaceholderImageUrl,
  SEED_SVG_TO_PLACEHOLDER_PATH,
} from "@/server/cms/placeholder-images";
import { signRevalidateWebhook, verifyRevalidateWebhook } from "@/server/cms/revalidate-webhook";
import { sanitizeCmsHtml } from "@/server/cms/sanitize-html";
import {
  clearCmsSnapshotCache,
  getPublishedPackageBySlug,
  listPublishedDestinations,
  listPublishedPackages,
  listPublishedPromotions,
  verifyPackagePublished,
} from "@/server/cms/wordpress-client";
import { resetServerEnvCache } from "@/server/config/env";
import { getHomePageData } from "@/server/services/storefront-service";

const revalidateTagMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children?: ReactNode; [k: string]: unknown }) =>
    createElement("a", { href, ...rest }, children),
}));

import { POST as revalidateRoutePost } from "@/app/api/revalidate/route";
import { OffersCarousel } from "@/components/b2c/OffersCarousel";

const TEST_SECRET = "super-secret-wp-webhook-hmac-key-2026";

describe("HMAC webhook verification & /api/revalidate (FR-01)", () => {
  beforeEach(() => {
    revalidateTagMock.mockReset();
    revalidatePathMock.mockReset();
    process.env.REVALIDATE_HMAC_SECRET = TEST_SECRET;
    process.env.REVALIDATE_MAX_SKEW_SECONDS = "300";
    resetServerEnvCache();
  });

  afterEach(() => {
    delete process.env.REVALIDATE_HMAC_SECRET;
    delete process.env.REVALIDATE_MAX_SKEW_SECONDS;
    resetServerEnvCache();
  });

  it("accepts a validly signed webhook and purges affected tags & localized paths", async () => {
    const body = JSON.stringify({ contentType: "package", slug: "bromo-sunrise", wpId: 101 });
    const ts = Math.floor(Date.now() / 1000);
    const sig = signRevalidateWebhook(TEST_SECRET, ts, body);

    const req = new NextRequest("http://localhost:3000/api/revalidate", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-wp-webhook-timestamp": String(ts),
        "x-wp-webhook-signature": sig,
      },
    });

    const res = await revalidateRoutePost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.revalidated).toBe(true);
    expect(json.paths).toEqual(
      expect.arrayContaining(["/en/packages/bromo-sunrise", "/id/packages/bromo-sunrise"]),
    );
    expect(revalidateTagMock).toHaveBeenCalledWith("cms:package:bromo-sunrise", { expire: 0 });
    expect(revalidateTagMock).toHaveBeenCalledWith("cms:package-id:101", { expire: 0 });
    expect(revalidatePathMock).toHaveBeenCalledWith("/en/packages/bromo-sunrise");
    expect(revalidatePathMock).toHaveBeenCalledWith("/id/packages/bromo-sunrise");
  });

  it("rejects forged signatures, tampered bodies, and replayed timestamps with 401", async () => {
    const body = JSON.stringify({ contentType: "post", slug: "packing-for-volcanic-sunrise-treks" });
    const nowSec = Math.floor(Date.now() / 1000);

    // Forged secret
    const badSig = signRevalidateWebhook("wrong-secret-key-at-least-16-chars", nowSec, body);
    const forgedReq = new NextRequest("http://localhost:3000/api/revalidate", {
      method: "POST",
      body,
      headers: {
        "x-wp-webhook-timestamp": String(nowSec),
        "x-wp-webhook-signature": badSig,
      },
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await revalidateRoutePost(forgedReq)).status).toBe(401);

    // Tampered body with original signature
    const validSig = signRevalidateWebhook(TEST_SECRET, nowSec, body);
    const tamperedReq = new NextRequest("http://localhost:3000/api/revalidate", {
      method: "POST",
      body: JSON.stringify({ contentType: "all" }),
      headers: {
        "x-wp-webhook-timestamp": String(nowSec),
        "x-wp-webhook-signature": validSig,
      },
    });
    expect((await revalidateRoutePost(tamperedReq)).status).toBe(401);

    // Stale replay (10 minutes old > 300s skew)
    const staleTs = nowSec - 600;
    const staleSig = signRevalidateWebhook(TEST_SECRET, staleTs, body);
    const staleReq = new NextRequest("http://localhost:3000/api/revalidate", {
      method: "POST",
      body,
      headers: {
        "x-wp-webhook-timestamp": String(staleTs),
        "x-wp-webhook-signature": staleSig,
      },
    });
    expect((await revalidateRoutePost(staleReq)).status).toBe(401);
    warnSpy.mockRestore();
    expect(revalidateTagMock).not.toHaveBeenCalled();
  });

  it("returns 503 when REVALIDATE_HMAC_SECRET is not configured", async () => {
    delete process.env.REVALIDATE_HMAC_SECRET;
    resetServerEnvCache();
    const req = new NextRequest("http://localhost:3000/api/revalidate", { method: "POST", body: "{}" });
    expect((await revalidateRoutePost(req)).status).toBe(503);
  });

  it("verifyRevalidateWebhook distinguishes missing headers and bad timestamps", () => {
    expect(
      verifyRevalidateWebhook({
        secret: TEST_SECRET,
        rawBody: "{}",
        signatureHeader: null,
        timestampHeader: null,
        maxSkewSeconds: 300,
      }),
    ).toEqual({ ok: false, reason: "MISSING_HEADERS" });

    expect(
      verifyRevalidateWebhook({
        secret: TEST_SECRET,
        rawBody: "{}",
        signatureHeader: "sha256=" + "a".repeat(64),
        timestampHeader: "not-a-timestamp",
        maxSkewSeconds: 300,
      }),
    ).toEqual({ ok: false, reason: "INVALID_TIMESTAMP" });
  });

  it("buildRevalidationPlan covers destination, post, promotion, and all scopes", () => {
    expect(buildRevalidationPlan({ contentType: "destination", slug: "komodo-flores" }).paths).toContain(
      "/id/destinations/komodo-flores",
    );
    const promoPlan = buildRevalidationPlan({ contentType: "promotion", slug: "dry-season-early-bird" });
    expect(promoPlan.tags).toEqual(
      expect.arrayContaining(["cms:promotions", "cms:promotion:dry-season-early-bird"]),
    );
    expect(promoPlan.paths).toEqual(expect.arrayContaining(["/en", "/id"]));
    expect(buildRevalidationPlan({ contentType: "all" }).tags).toEqual(
      expect.arrayContaining(["cms:all", "cms:promotions"]),
    );
  });
});

describe("sanitizeCmsHtml", () => {
  it("strips scripts, iframes, inline handlers, and javascript: URLs", () => {
    const dirty = `<p onclick="evil()">Safe text</p><script>alert(1)</script><iframe src="https://evil.example"></iframe><a href="javascript:alert(2)">Bad</a><a href="https://indonesiaepic.example">Good</a>`;
    const clean = sanitizeCmsHtml(dirty);
    expect(clean).toContain("<p>Safe text</p>");
    expect(clean).toContain('<a href="https://indonesiaepic.example">Good</a>');
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");
  });
});

describe("WordPress CMS client (FR-02, BR-1, R7)", () => {
  afterEach(() => {
    delete process.env.WORDPRESS_GRAPHQL_URL;
    resetServerEnvCache();
    clearCmsSnapshotCache();
    vi.restoreAllMocks();
  });

  it("exposes only published packages and supports both en and id locales (BR-1)", async () => {
    const enPackages = await listPublishedPackages("en");
    const idPackages = await listPublishedPackages("id");
    expect(enPackages.length).toBeGreaterThanOrEqual(4);
    expect(idPackages.length).toBe(enPackages.length);
    expect(enPackages.every((p) => p.status === "published")).toBe(true);
    expect(enPackages.find((p) => p.id === "998")).toBeUndefined();
    expect(enPackages.find((p) => p.id === "999")).toBeUndefined();

    // Draft & archived slugs/IDs return null
    await expect(getPublishedPackageBySlug("unpublished-draft-expedition", "en")).resolves.toBeNull();
    await expect(getPublishedPackageBySlug("retired-archived-tour", "en")).resolves.toBeNull();
    await expect(verifyPackagePublished("998")).resolves.toBeNull();
    await expect(verifyPackagePublished("999")).resolves.toBeNull();

    // Published package resolves in both locales
    const enPkg = await verifyPackagePublished("101", "en");
    const idPkg = await verifyPackagePublished("101", "id");
    expect(enPkg?.slug).toBe("bromo-sunrise");
    expect(idPkg?.title).not.toBe(enPkg?.title);

    const idDestinations = await listPublishedDestinations("id");
    expect(idDestinations[0]?.locale).toBe("id");
  });

  it("falls back to last-known-good snapshot if WordPress suffers a transient 5xx (R7)", async () => {
    process.env.WORDPRESS_GRAPHQL_URL = "https://cms.example.test/graphql";
    resetServerEnvCache();

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              tourPackages: {
                nodes: [
                  {
                    id: 501,
                    slug: "live-wp-tour",
                    status: "published",
                    title: "Live WP Volcano Tour",
                    destinationSlug: "east-java-volcanoes",
                    destinationName: "East Java",
                    durationDays: 3,
                    durationNights: 2,
                    summary: "Summary",
                    description: "Description",
                    heroImage: { url: "https://res.cloudinary.com/demo/image/upload/sample.jpg", alt: "Hero" },
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));

    const first = await verifyPackagePublished("501", "en");
    expect(first).toEqual({ id: "501", slug: "live-wp-tour", title: "Live WP Volcano Tour" });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secondDuringOutage = await verifyPackagePublished("501", "en");
    warnSpy.mockRestore();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(secondDuringOutage).toEqual(first);
  });

  it("loads CMS promotions via WPGraphQL, filters draft/expired/future promos, sanitizes hrefs, and handles 0, <3, and >3 counts", async () => {
    process.env.WORDPRESS_GRAPHQL_URL = "https://cms.example.test/graphql";
    resetServerEnvCache();

    const nowMs = Date.parse("2027-04-15T10:00:00Z");

    const makeWpPromo = (id: number, overrides: Record<string, unknown> = {}) => ({
      id,
      slug: `promo-${id}`,
      status: "publish",
      eyebrow: "CMS Promo",
      highlightLabel: `Save ${id * 5}%`,
      title: `Deal #${id}`,
      summary: `Summary for deal ${id}`,
      validUntilLabel: "Limited time",
      ctaLabel: "Explore",
      href: `/packages/deal-${id}`,
      tone: id % 3 === 0 ? "mint" : id % 2 === 0 ? "warm" : "brand",
      startsAt: "2027-04-01T00:00:00Z",
      endsAt: "2027-05-01T00:00:00Z",
      ...overrides,
    });

    // Case 1: 0 ongoing promotions (only draft + expired + future)
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            promotions: {
              nodes: [
                makeWpPromo(1, { status: "draft" }),
                makeWpPromo(2, { endsAt: "2027-04-10T00:00:00Z" }),
                makeWpPromo(3, { startsAt: "2027-04-20T00:00:00Z" }),
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const zeroPromos = await listPublishedPromotions("en", { nowMs });
    expect(zeroPromos).toHaveLength(0);
    expect(getOffersLayoutMode(zeroPromos.length)).toBe("hidden");
    const zeroHtml = renderToStaticMarkup(
      createElement(OffersCarousel, {
        heading: "Offers for you",
        prevLabel: "Prev",
        nextLabel: "Next",
        promotions: zeroPromos,
      }),
    );
    expect(zeroHtml).toBe("");

    // Case 2: < 3 ongoing promotions (2 active, plus unsafe href sanitized to /packages)
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            promotions: {
              nodes: [
                makeWpPromo(10, { href: "javascript:alert(1)" }),
                makeWpPromo(11, { href: "//evil.example/phish" }),
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const twoPromos = await listPublishedPromotions("en", { nowMs });
    expect(twoPromos).toHaveLength(2);
    expect(twoPromos.every((p) => p.href === "/packages")).toBe(true);
    expect(getOffersLayoutMode(twoPromos.length)).toBe("grid");
    expect(getOffersLayoutMode(1)).toBe("grid");
    expect(getOffersLayoutMode(3)).toBe("grid");
    const twoHtml = renderToStaticMarkup(
      createElement(OffersCarousel, {
        heading: "Offers for you",
        prevLabel: "Prev",
        nextLabel: "Next",
        promotions: twoPromos,
      }),
    );
    expect(twoHtml).toContain('data-offers-mode="grid"');
    expect(twoHtml).not.toContain("offers-strip-carousel");
    expect(twoHtml).not.toContain("offers-nav-btn");
    expect(twoHtml).toContain("Deal #10");
    expect(twoHtml).toContain("Deal #11");

    // Case 3: > 3 ongoing promotions (5 active) — none dropped, switches to scrollable carousel mode
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            promotions: {
              nodes: [1, 2, 3, 4, 5].map((i) => makeWpPromo(20 + i)),
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const fivePromos = await listPublishedPromotions("en", { nowMs });
    expect(fivePromos).toHaveLength(5);
    expect(getOffersLayoutMode(fivePromos.length)).toBe("carousel");
    const fiveHtml = renderToStaticMarkup(
      createElement(OffersCarousel, {
        heading: "Offers for you",
        prevLabel: "Prev",
        nextLabel: "Next",
        promotions: fivePromos,
      }),
    );
    expect(fiveHtml).toContain('data-offers-mode="carousel"');
    expect(fiveHtml).toContain("offers-strip-carousel");
    expect(fiveHtml).toContain("offers-nav-btn");
    expect(fiveHtml).toContain("Deal #21");
    expect(fiveHtml).toContain("Deal #25");

    // Also verify default fallback Home data exposes 3 promos (grid mode)
    delete process.env.WORDPRESS_GRAPHQL_URL;
    resetServerEnvCache();
    const home = await getHomePageData("en");
    expect(home.promotions).toHaveLength(3);
    expect(getOffersLayoutMode(home.promotions.length)).toBe("grid");
  });

  it("gracefully returns empty promotions when live WPGraphQL does not expose the promotions field yet", async () => {
    process.env.WORDPRESS_GRAPHQL_URL = "https://cms.example.test/graphql";
    resetServerEnvCache();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          errors: [{ message: 'Cannot query field "promotions" on type "RootQuery".' }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const promos = await listPublishedPromotions("en");
    warnSpy.mockRestore();

    expect(promos).toEqual([]);
  });

  it("maps WordPress seed SVG URLs to local photographic placeholders while preserving uploaded WP media URLs", () => {
    expect(
      resolveSeedPlaceholderImageUrl(
        "https://cms.indonesiaepic.com/cms/wp-content/plugins/indonesia-epic-headless/assets/seed/dest-raja-ampat.svg",
      ),
    ).toBe("/images/placeholders/dest-raja-ampat.jpg");

    const realWpUpload = "https://cms.indonesiaepic.com/cms/wp-content/uploads/2026/12/real-raja-ampat.jpg";
    expect(resolveSeedPlaceholderImageUrl(realWpUpload)).toBe(realWpUpload);

    for (const relPath of Object.values(SEED_SVG_TO_PLACEHOLDER_PATH)) {
      const diskPath = join(process.cwd(), "public", relPath.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing placeholder asset on disk: ${diskPath}`).toBe(true);
    }
  });

  it("canonicalizes localized WPGraphQL package IDs to their published EN post ID for schedules and checkout", async () => {
    process.env.WORDPRESS_GRAPHQL_URL = "https://cms.example.test/graphql";
    resetServerEnvCache();

    const makePkgNode = (id: number, slug: string, title: string, status = "publish") => ({
      id,
      slug,
      status,
      title,
      destinationSlug: "east-java-volcanoes",
      destinationName: "East Java Highlands",
      durationDays: 3,
      durationNights: 2,
      summary: "Summary",
      description: "Description",
      heroImage: { url: "https://cms.indonesiaepic.com/cms/wp-content/uploads/2026/12/pkg-bromo.jpg", alt: "Hero" },
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as { variables?: { locale?: string } };
      const loc = parsed.variables?.locale;
      const nodes =
        loc === "id"
          ? [
              makePkgNode(15, "bromo-sunrise", "Ekspedisi Bromo & Kawah Ijen"),
              makePkgNode(17, "unpublished-en-tour", "Tur Tanpa EN Terbit"),
            ]
          : [
              makePkgNode(14, "bromo-sunrise", "Bromo & Ijen Crater Highland Expedition"),
              makePkgNode(16, "unpublished-en-tour", "Draft EN Tour", "draft"),
            ];
      return new Response(JSON.stringify({ data: { tourPackages: { nodes } } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const idPackages = await listPublishedPackages("id");
    expect(idPackages.find((p) => p.slug === "bromo-sunrise")?.id).toBe("14");

    const idBySlug = await getPublishedPackageBySlug("bromo-sunrise", "id");
    expect(idBySlug?.id).toBe("14");
    expect(idBySlug?.title).toBe("Ekspedisi Bromo & Kawah Ijen");

    // Checkout verification with Admin's EN wpPackageId ("14") succeeds in Indonesian locale
    await expect(verifyPackagePublished("14", "id")).resolves.toEqual({
      id: "14",
      slug: "bromo-sunrise",
      title: "Ekspedisi Bromo & Kawah Ijen",
    });

    // If the canonical EN package is draft, verifying its EN ID ("16") in ID locale is rejected (BR-1)
    await expect(verifyPackagePublished("16", "id")).resolves.toBeNull();
  });
});
