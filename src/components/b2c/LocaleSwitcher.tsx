"use client";

import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { SUPPORTED_LOCALES } from "@/i18n/routing";

export function LocaleSwitcher() {
  const current = useLocale();
  const pathname = usePathname();

  return (
    <div className="locale-switcher" role="group" aria-label="Language">
      {SUPPORTED_LOCALES.map((loc) => (
        <Link
          key={loc}
          href={pathname}
          locale={loc}
          className="locale-pill"
          aria-current={loc === current ? "true" : undefined}
        >
          {loc.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
