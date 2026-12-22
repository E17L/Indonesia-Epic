"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useSignOut } from "@/hooks/useAdminAuth";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/schedules", label: "Schedules" },
  { href: "/admin/tiers", label: "Tiers" },
  { href: "/admin/partners", label: "Partners" },
  { href: "/admin/payments", label: "Transfers" },
  { href: "/admin/refunds", label: "Refunds" },
  { href: "/admin/audit-logs", label: "Audit Logs" },
] as const;

export function AdminHeader({ fullName, role }: { fullName: string; role: string }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { signOut, signingOut } = useSignOut("/admin/login");

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <div className="portal-brand-group">
          <Link href="/admin" className="brand-mark">
            Indonesia Epic
          </Link>
          <span className="badge badge-brand">Ops &amp; Finance</span>
        </div>

        <div className="nav-cluster">
          <button
            type="button"
            className="nav-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="admin-primary-nav"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>

          <nav
            id="admin-primary-nav"
            className={menuOpen ? "nav-links nav-links-compact nav-links-open" : "nav-links nav-links-compact"}
            aria-label="Admin"
          >
            {ADMIN_NAV_ITEMS.map((item) => (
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

          <div className="portal-user-actions">
            <span className="badge badge-brand">
              {fullName} · {role}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-outline-brand btn-sm"
              onClick={signOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
