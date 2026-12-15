"use client";

import Link from "next/link";
import { useSignOut } from "@/hooks/useAdminAuth";

export function AdminHeader({ fullName, role }: { fullName: string; role: string }) {
  const { signOut, signingOut } = useSignOut("/admin/login");

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href="/admin" className="brand-mark">
          Indonesia Epic · Admin
        </Link>
        <nav className="nav-links" aria-label="Admin">
          <Link href="/admin" className="nav-link">
            Overview
          </Link>
          <Link href="/admin/schedules" className="nav-link">
            Schedules
          </Link>
          <Link href="/admin/tiers" className="nav-link">
            Partner Tiers
          </Link>
          <Link href="/admin/partners" className="nav-link">
            Partner Agencies
          </Link>
          <Link href="/admin/payments" className="nav-link">
            Payments &amp; Transfers
          </Link>
          <span className="badge badge-brand">
            {fullName} ({role})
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
