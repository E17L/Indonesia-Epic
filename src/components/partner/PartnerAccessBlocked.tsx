"use client";

import { usePartnerSignOut } from "@/hooks/usePartnerAuth";

export function PartnerAccessBlocked({
  email,
  reason,
}: {
  email: string;
  reason: string;
}) {
  const { signOut, signingOut } = usePartnerSignOut();

  return (
    <div className="auth-center">
      <section className="surface-panel auth-card" role="alert">
        <span className="badge badge-sold">403 Partner Access Restricted</span>
        <h1 className="panel-heading">Partner Portal Restricted</h1>
        <p className="panel-subtitle">
          Signed in as <strong>{email}</strong>. {reason}
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={signingOut}
          onClick={signOut}
        >
          {signingOut ? "Signing out…" : "Sign Out"}
        </button>
      </section>
    </div>
  );
}
