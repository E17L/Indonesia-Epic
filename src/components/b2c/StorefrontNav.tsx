"use client";

import { useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { LocaleSwitcher } from "./LocaleSwitcher";

export interface StorefrontNavItem {
  href: "/destinations" | "/packages" | "/blog" | "/bookings/lookup" | "/account";
  label: string;
}

export function StorefrontNav({
  items,
  menuLabel,
  closeMenuLabel,
}: {
  items: StorefrontNavItem[];
  menuLabel: string;
  closeMenuLabel: string;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (href: StorefrontNavItem["href"]) => {
    if (href === "/bookings/lookup") {
      return pathname.startsWith("/bookings");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="nav-cluster">
      <button
        type="button"
        className="nav-menu-toggle"
        aria-expanded={menuOpen}
        aria-controls="storefront-primary-nav"
        onClick={() => setMenuOpen((prev) => !prev)}
      >
        {menuOpen ? closeMenuLabel : menuLabel}
      </button>

      <nav
        id="storefront-primary-nav"
        className={menuOpen ? "nav-links nav-links-open" : "nav-links"}
        aria-label="Main"
      >
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="nav-link"
            aria-current={isActive(item.href) ? "page" : undefined}
            onClick={() => setMenuOpen(false)}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <LocaleSwitcher />
    </div>
  );
}
