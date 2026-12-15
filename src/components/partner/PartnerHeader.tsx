"use client";

import Link from "next/link";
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
  const { signOut, signingOut } = usePartnerSignOut();

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <div>
          <Link href="/partner" className="brand-mark">
            {companyName}
          </Link>
          <span className="badge badge-brand">
            {agencyCode} · {tierName} Tier
          </span>
        </div>

        <nav className="nav-links" aria-label="Partner Hub">
          <Link href="/partner" className="nav-link">
            Bookings
          </Link>
          <Link href="/partner/catalog" className="nav-link">
            Net Rate Catalog
          </Link>
          <Link href="/partner/finance" className="nav-link">
            Finance &amp; Invoices
          </Link>
          {staffRole === "agency_admin" ? (
            <Link href="/partner/team" className="nav-link">
              Team
            </Link>
          ) : null}
          <span className={`badge ${agencyStatus === "suspended" ? "badge-sold" : "badge-ok"}`}>
            {staffName} ({staffRole === "agency_admin" ? "Admin" : "Agent"})
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={signOut}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign Out"}
          </button>
        </nav>
      </div>
    </header>
  );
}
