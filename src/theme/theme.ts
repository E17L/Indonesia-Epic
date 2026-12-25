/**
 * Single Source of Truth for UI Colors & Typography.
 *
 * Redesigning the visual identity (palette, brand colors, font families, type scale,
 * weights, line heights, or letter spacing) only requires editing `appTheme` below.
 * `globals.css` and all UI components consume the generated CSS custom properties.
 */

export const appTheme = {
  colors: {
    // Surfaces & backgrounds (Indonesia Travel Atlas theme)
    background: "#f5f6fc",
    surface: "#ffffff",
    surfaceMuted: "#eff0ff",
    surfaceAtlasGallery: "#fafbfe",
    surfaceAtlasPeriwinkle: "#eaeeff",
    surfaceAtlasPeriwinkleDeep: "#d6dffc",
    surfaceMint: "rgba(193, 230, 209, 0.45)",
    surfaceSkeleton: "#d2d5e8",
    headerBackdrop: "rgba(255, 255, 255, 0.94)",

    // Hero banner & footer
    heroGradientStart: "#020284",
    heroGradientEnd: "#1211ca",
    heroOverlayHover: "rgba(255, 255, 255, 0.12)",
    heroPhotoFallbackBg: "#080b16",
    heroPhotoScrimLeft:
      "linear-gradient(90deg, rgba(8, 11, 22, 0.92) 0%, rgba(8, 11, 22, 0.81) 30%, rgba(8, 11, 22, 0.52) 46%, rgba(8, 11, 22, 0.14) 63%, rgba(8, 11, 22, 0) 81%, rgba(8, 11, 22, 0) 100%)",
    heroPhotoScrimBottom:
      "linear-gradient(180deg, rgba(8, 11, 22, 0) 0%, rgba(8, 11, 22, 0) 54%, rgba(8, 11, 22, 0.12) 70%, rgba(8, 11, 22, 0.76) 100%)",
    heroCtaEdge: "rgba(255, 255, 255, 0.24)",
    heroDotInactive: "rgba(255, 255, 255, 0.56)",
    heroDotTrack: "rgba(255, 255, 255, 0.32)",
    heroThumbBorder: "rgba(255, 255, 255, 0.26)",
    newsletterGradient: "linear-gradient(90deg, #eaeeff 0%, #eaeeff 52%, #d6dffc 100%)",
    footerBg: "#020284",
    footerCardBg: "#1211ca",

    // Typography / Ink
    inkPrimary: "#000000",
    inkSecondary: "#474761",
    inkProse: "#202035",
    inkOnBrand: "#ffffff",
    inkOnHero: "#ffffff",
    inkOnHeroMuted: "#ecedff",
    inkHeroEyebrow: "#c1e6d1",

    // Brand & accents
    brand: "#1211ca",
    brandHover: "#020284",
    accent: "#db1818",
    routeOrange: "#cd7000",
    landMint: "#c1e6d1",
    landGreen: "#a3debe",

    // Borders & elevation
    border: "#e0e3ef",
    borderAtlas: "#cdd7ea",
    borderOnHero: "rgba(255, 255, 255, 0.35)",
    cardOverlayScrim: "linear-gradient(to top, rgba(0, 0, 0, 0.78) 0%, rgba(0, 0, 0, 0.28) 52%, rgba(0, 0, 0, 0) 100%)",
    shadowPill: "0 1px 2px rgba(2, 2, 132, 0.08)",
    shadowAtlasCard: "0 10px 28px -12px rgba(2, 2, 132, 0.12)",
    shadowHeroThumb: "0 12px 26px -8px rgba(8, 11, 22, 0.55)",
    shadowCardHover: "0 12px 28px -12px rgba(2, 2, 132, 0.16)",

    // Semantic badges & states
    badgeBrandBg: "#eaeaff",
    badgeBrandInk: "#020284",
    statusAvailableBg: "#c1e6d1",
    statusAvailableInk: "#174731",
    statusFullBg: "#fff0f0",
    statusFullInk: "#db1818",
    statusWarningBg: "#fff0df",
    statusWarningInk: "#813d00",
  },

  typography: {
    fontFamily: {
      body: 'var(--font-montserrat), system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      heading: 'var(--font-montserrat), system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      annotation: 'var(--font-caveat), cursive',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    },
    fontSize: {
      xs: "0.75rem",
      sm: "0.8125rem",
      caption: "0.84rem",
      bodySm: "0.9rem",
      nav: "0.9375rem",
      base: "1rem",
      leadSm: "1.02rem",
      lead: "1.0625rem",
      cardTitle: "1.125rem",
      panelTitle: "1.25rem",
      proseH2: "1.4rem",
      annotation: "1.75rem",
      sectionTitle: "clamp(1.65rem, 2.8vw, 2.25rem)",
      heroTitle: "clamp(2.25rem, 4.6vw, 3.5rem)",
    },
    fontWeight: {
      regular: "400",
      medium: "500",
      semibold: "600",
      bold: "700",
      extrabold: "800",
      black: "900",
    },
    lineHeight: {
      tight: "1.08",
      snug: "1.3",
      normal: "1.6",
    },
    letterSpacing: {
      tighter: "-0.03em",
      tight: "-0.02em",
      normal: "0em",
      wide: "0.08em",
    },
  },

  /** Palette for fallback SVG artwork when Headless WordPress media is not connected. */
  illustrationPalette: {
    volcanoDark: "#0f172a",
    volcanoAmber: "#d97706",
    volcanoEmber: "#ea580c",
    komodoDeep: "#0c4a6e",
    komodoTeal: "#0d9488",
    komodoAqua: "#14b8a6",
    baliForest: "#064e3b",
    baliJade: "#065f46",
    baliEmerald: "#10b981",
    baliMint: "#34d399",
    rajaNavy: "#1e3a8a",
    rajaCyan: "#06b6d4",
    rajaSky: "#22d3ee",
    craterTeal: "#0f766e",
    craterBlue: "#38bdf8",
    journalGold: "#f59e0b",
    journalOrange: "#fb923c",
    slateDark: "#1e293b",
    neutralDark: "#334155",
    neutralMid: "#64748b",
    sunGlow: "rgba(255, 255, 255, 0.12)",
    ridgeShadow: "rgba(15, 23, 42, 0.38)",
  },
} as const;

export type AppTheme = typeof appTheme;

function toKebabCase(input: string): string {
  return input.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** Builds the `:root` CSS custom properties stylesheet from `appTheme`. */
export function buildThemeCssVariables(theme: AppTheme = appTheme): string {
  const lines: string[] = [];

  for (const [key, value] of Object.entries(theme.colors)) {
    lines.push(`  --color-${toKebabCase(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.typography.fontFamily)) {
    lines.push(`  --font-${toKebabCase(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.typography.fontSize)) {
    lines.push(`  --text-${toKebabCase(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.typography.fontWeight)) {
    lines.push(`  --weight-${toKebabCase(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.typography.lineHeight)) {
    lines.push(`  --leading-${toKebabCase(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.typography.letterSpacing)) {
    lines.push(`  --tracking-${toKebabCase(key)}: ${value};`);
  }

  return `:root {\n${lines.join("\n")}\n}`;
}

export const themeCssVariablesText = buildThemeCssVariables(appTheme);
