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
      <section className="surface-panel return-card form-stack" role="alert">
        <span className="hero-accent-rule" aria-hidden="true" />
        <div>
          <span className="badge badge-sold">403 Partner Access Restricted</span>
        </div>
        <h1 className="return-heading">Partner portal restricted</h1>
        <p className="muted-copy">
          Signed in as <strong>{email}</strong>. {reason}
        </p>
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-outline-brand"
            disabled={signingOut}
            onClick={signOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </section>
    </div>
  );
}
