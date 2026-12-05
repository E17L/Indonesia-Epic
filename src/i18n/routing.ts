import { defineRouting } from "next-intl/routing";

/**
 * MVP public storefront locales (DECISIONS.md B-11).
 * Future target locales (`zh-CN`, `zh-TW`, `ja`, `ru`) can be enabled by adding
 * their message catalogs and appending their codes here.
 */
export const SUPPORTED_LOCALES = ["en", "id"] as const;
export const FUTURE_LOCALES = ["zh-CN", "zh-TW", "ja", "ru"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "en";

export const routing = defineRouting({
  locales: SUPPORTED_LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
});
