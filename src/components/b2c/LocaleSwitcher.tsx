"use client";

import { useLocaleSwitch } from "@/hooks/useLocaleSwitch";
import { Link } from "@/i18n/navigation";

export function LocaleSwitcher() {
  const options = useLocaleSwitch();

  return (
    <div className="locale-switcher" role="group" aria-label="Language">
      {options.map((opt) => (
        <Link
          key={opt.locale}
          href={opt.href}
          locale={opt.locale}
          className="locale-pill"
          aria-current={opt.isCurrent ? "true" : undefined}
        >
          {opt.label}
        </Link>
      ))}
    </div>
  );
}
