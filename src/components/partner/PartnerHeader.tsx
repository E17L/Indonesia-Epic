"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { usePartnerSignOut } from "@/hooks/usePartnerAuth";

export function PartnerHeader({
  companyName,
  agencyCode,
  tierName,
  agencyStatus,
  staffName,
  staffRole,
}: {
  companyName: string;
  agencyCode: string;
  tierName: string;
  agencyStatus: "approved" | "suspended";
  staffName: string;
  staffRole: "agency_admin" | "agency_agent";
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { signOut, signingOut } = usePartnerSignOut();

  const isActive = (href: string) => {
    if (href === "/partner") {
      return pathname === "/partner" || pathname.startsWith("/partner/bookings");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <div className="portal-brand-group">
          <Link href="/partner" className="brand-mark">
            {companyName}
          </Link>
          <span className="badge badge-brand">
            {agencyCode} · {tierName}
          </span>
        </div>

        <div className="nav-cluster">
          <button
            type="button"
            className="nav-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="partner-primary-nav"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>

          <nav
            id="partner-primary-nav"
            className={menuOpen ? "nav-links nav-links-open" : "nav-links"}
            aria-label="Partner Hub"
          >
            <Link
              href="/partner"
              className="nav-link"
              aria-current={isActive("/partner") ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              Bookings
            </Link>
            <Link
              href="/partner/catalog"
              className="nav-link"
              aria-current={isActive("/partner/catalog") ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              Net Rate Catalog
            </Link>
            <Link
              href="/partner/finance"
              className="nav-link"
              aria-current={isActive("/partner/finance") ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              Finance &amp; Invoices
            </Link>
            {staffRole === "agency_admin" ? (
              <Link
                href="/partner/team"
                className="nav-link"
                aria-current={isActive("/partner/team") ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
              >
                Team
              </Link>
            ) : null}
          </nav>

          <div className="portal-user-actions">
            <span
              className={`badge ${agencyStatus === "suspended" ? "badge-sold" : "badge-ok"}`}
            >
              {staffName} · {staffRole === "agency_admin" ? "Admin" : "Agent"}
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
