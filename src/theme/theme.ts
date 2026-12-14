/**
 * Single Source of Truth for UI Colors & Typography.
 *
 * Redesigning the visual identity (palette, brand colors, font families, type scale,
 * weights, line heights, or letter spacing) only requires editing `appTheme` below.
 * `globals.css` and all UI components consume the generated CSS custom properties.
 */

export const appTheme = {
  colors: {
    // Surfaces & backgrounds
    background: "#f8fafc",
    surface: "#ffffff",
    surfaceMuted: "#f1f5f9",
    surfaceSkeleton: "#cbd5e1",
    headerBackdrop: "rgba(255, 255, 255, 0.94)",

    // Hero banner
    heroGradientStart: "#0f172a",
    heroGradientEnd: "#134e4a",
    heroOverlayHover: "rgba(248, 250, 252, 0.1)",

    // Typography / Ink
    inkPrimary: "#0f172a",
    inkSecondary: "#475569",
    inkProse: "#1e293b",
    inkOnBrand: "#ffffff",
    inkOnHero: "#f8fafc",
    inkOnHeroMuted: "#cbd5e1",
    inkHeroEyebrow: "#5eead4",

    // Brand & accents
    brand: "#0f766e",
    brandHover: "#115e59",
    accent: "#d97706",

    // Borders & elevation
    border: "#e2e8f0",
    borderOnHero: "rgba(248, 250, 252, 0.35)",
    shadowPill: "0 1px 2px rgba(15, 23, 42, 0.08)",
    shadowCardHover: "0 10px 24px -10px rgba(15, 23, 42, 0.14)",

    // Semantic badges & states
    badgeBrandBg: "#ccfbf1",
    badgeBrandInk: "#115e59",
    statusAvailableBg: "#ecfdf5",
    statusAvailableInk: "#065f46",
    statusFullBg: "#fef2f2",
    statusFullInk: "#991b1b",
    statusWarningBg: "#fffbeb",
    statusWarningInk: "#92400e",
  },

  typography: {
    fontFamily: {
      body: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      heading: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    },
    fontSize: {
      xs: "0.76rem",
      sm: "0.82rem",
      caption: "0.84rem",
      bodySm: "0.92rem",
      nav: "0.95rem",
      base: "1rem",
      leadSm: "1.02rem",
      lead: "1.075rem",
      cardTitle: "1.15rem",
      panelTitle: "1.25rem",
      proseH2: "1.4rem",
      sectionTitle: "clamp(1.5rem, 2.6vw, 2.1rem)",
      heroTitle: "clamp(1.9rem, 4vw, 3rem)",
    },
    fontWeight: {
      regular: "400",
      medium: "500",
      semibold: "600",
      bold: "700",
      extrabold: "800",
    },
    lineHeight: {
      tight: "1.15",
      snug: "1.35",
      normal: "1.6",
    },
    letterSpacing: {
      tighter: "-0.025em",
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
