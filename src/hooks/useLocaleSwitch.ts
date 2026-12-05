"use client";

import { useLocale } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { SUPPORTED_LOCALES, type AppLocale } from "@/i18n/routing";

export interface LocaleSwitchOption {
  locale: AppLocale;
  label: string;
  href: string;
  isCurrent: boolean;
}

/** Provides ready-to-render locale switch targets for the active route. */
export function useLocaleSwitch(): LocaleSwitchOption[] {
  const current = useLocale();
  const pathname = usePathname();

  return SUPPORTED_LOCALES.map((locale) => ({
    locale,
    label: locale.toUpperCase(),
    href: pathname,
    isCurrent: locale === current,
  }));
}
