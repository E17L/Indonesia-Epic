"use client";

import { useSignOut } from "@/hooks/useAdminAuth";

export function AdminAccessDenied({ email, role }: { email: string; role: string }) {
  const { signOut, signingOut } = useSignOut("/admin/login");

  return (
    <div className="auth-center">
      <section className="surface-panel return-card form-stack" role="alert">
        <span className="hero-accent-rule" aria-hidden="true" />
        <div>
          <span className="badge badge-sold">403 Forbidden</span>
        </div>
        <h1 className="return-heading">Access denied</h1>
        <p className="muted-copy">
          Signed in as <strong>{email}</strong> (<code className="mono-code">{role}</code>). Only{" "}
          <code className="mono-code">ops_admin</code> and{" "}
          <code className="mono-code">super_admin</code> accounts may access this portal.
        </p>
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-outline-brand"
            onClick={signOut}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out & switch account"}
          </button>
        </div>
      </section>
    </div>
  );
}
