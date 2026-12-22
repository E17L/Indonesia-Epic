import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCurrency, formatCutoffWib, formatLongDate, formatShortDate } from "@/lib/formatters";
import {
  getBlogPostDetailData,
  getDestinationDetailData,
  getHomePageData,
} from "@/server/services/storefront-service";
import { fetchPackageAvailability } from "@/services/b2c/availability-api";
import { appTheme, buildThemeCssVariables } from "@/theme/theme";

const SRC_DIR = fileURLToPath(new URL("..", import.meta.url));

function collectFiles(dir: string, ext: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectFiles(full, ext));
    } else if (entry.endsWith(ext) && !entry.endsWith(".test.ts") && !entry.endsWith(".test.tsx")) {
      results.push(full);
    }
  }
  return results;
}

describe("Centralized Theme (src/theme/theme.ts)", () => {
  it("generates CSS custom properties for every color and typography token", () => {
    const css = buildThemeCssVariables(appTheme);
    expect(css).toContain("--color-brand: #1211ca;");
    expect(css).toContain("--color-background: #f5f6fc;");
    expect(css).toContain("--color-footer-bg: #020284;");
    expect(css).toContain("--font-body:");
    expect(css).toContain("--font-heading:");
    expect(css).toContain("--font-annotation:");
    expect(css).toContain("--text-hero-title:");
    expect(css).toContain("--weight-bold: 700;");
    expect(css).toContain("--weight-black: 900;");
    expect(css).toContain("--leading-normal: 1.6;");
    expect(css).toContain("--tracking-tight: -0.02em;");
  });

  it("keeps globals.css free of hardcoded colors and raw typography values", () => {
    const css = readFileSync(join(SRC_DIR, "app", "globals.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );

    // Zero hex/rgb/hsl color literals in globals.css
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\s*\(/i);
    expect(css).not.toMatch(/\bhsla?\s*\(/i);

    // Every typographic property in globals.css must reference a CSS custom property
    const typographicDecls = [
      ...css.matchAll(/\b(font-family|font-size|font-weight|line-height|letter-spacing)\s*:\s*([^;]+);/g),
    ];
    expect(typographicDecls.length).toBeGreaterThan(0);
    for (const [, prop, val] of typographicDecls) {
      const trimmed = (val ?? "").trim();
      expect(trimmed, `${prop}: ${trimmed} should reference var(--...)`).toMatch(/^var\(--/);
    }
  });

  it("forbids inline styles, hardcoded colors, direct fetch(), and direct DB/CMS imports in UI & route files", () => {
    const uiFiles = [
      ...collectFiles(join(SRC_DIR, "app"), ".tsx"),
      ...collectFiles(join(SRC_DIR, "components"), ".tsx"),
    ];
    const apiRouteFiles = collectFiles(join(SRC_DIR, "app", "api"), ".ts");

    expect(uiFiles.length).toBeGreaterThan(0);
    for (const file of uiFiles) {
      const src = readFileSync(file, "utf8");
      expect(src, `${file} must not use inline style={{ ... }}`).not.toMatch(/\bstyle\s*=\s*\{\{/);
      expect(src, `${file} must not hardcode hex colors`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, `${file} must not call fetch() directly`).not.toMatch(/\bfetch\s*\(/);
      expect(src, `${file} must go through services, not wordpress-client`).not.toContain(
        "@/server/cms/wordpress-client",
      );
      expect(src, `${file} must go through services, not db/client`).not.toContain("@/server/db/");
    }

    for (const routeFile of apiRouteFiles) {
      const src = readFileSync(routeFile, "utf8");
      expect(src, `${routeFile} must delegate to services rather than db/client`).not.toContain(
        "@/server/db/",
      );
      expect(src, `${routeFile} must delegate to services rather than wordpress-client`).not.toContain(
        "@/server/cms/wordpress-client",
      );
    }
  });
});

describe("Extracted formatters, client availability service, and storefront service", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("formats currency, dates, and WIB cutoffs consistently for en and id", () => {
    expect(formatCurrency(2_500_000, "IDR", "id")).toContain("2.500.000");
    expect(formatShortDate("2027-05-10", "en")).toContain("2027");
    expect(formatLongDate("2026-11-15T08:00:00.000Z", "id")).toContain("2026");
    // 10:00 UTC == 17:00 WIB (UTC+7)
    expect(formatCutoffWib("2027-05-01T10:00:00.000Z", "en")).toContain("17:00");
  });

  it("fetchPackageAvailability calls the no-store endpoint and returns schedules", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          packageId: "101",
          slug: "bromo-sunrise",
          schedules: [{ id: "s1", availableSlots: 5, isFull: false }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const schedules = await fetchPackageAvailability("bromo-sunrise");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/packages/bromo-sunrise/availability",
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(schedules).toHaveLength(1);
  });

  it("storefront-service curates homepage slices and formats blog publication dates", async () => {
    const home = await getHomePageData("en");
    expect(home.featuredDestinations.length).toBeLessThanOrEqual(4);
    expect(home.featuredPackages.length).toBeLessThanOrEqual(4);
    expect(home.latestPosts.length).toBeLessThanOrEqual(3);

    const dest = await getDestinationDetailData("east-java-volcanoes", "id");
    expect(dest?.packages.every((p) => p.destinationSlug === "east-java-volcanoes")).toBe(true);

    const post = await getBlogPostDetailData("packing-for-volcanic-sunrise-treks", "id");
    expect(post?.formattedPublishedDate).toContain("2026");
  });
});
