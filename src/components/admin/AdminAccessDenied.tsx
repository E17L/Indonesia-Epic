"use client";

import { useSignOut } from "@/hooks/useAdminAuth";

export function AdminAccessDenied({ email, role }: { email: string; role: string }) {
  const { signOut, signingOut } = useSignOut("/admin/login");

  return (
    <div className="auth-center">
      <section className="surface-panel auth-card" role="alert">
        <span className="badge badge-sold">403 Forbidden</span>
        <h1 className="panel-heading">Access Denied</h1>
        <p className="panel-subtitle">
          Signed in as <strong>{email}</strong> (<code>{role}</code>). Only{" "}
          <code>ops_admin</code> and <code>super_admin</code> accounts may access this portal.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={signOut}
          disabled={signingOut}
        >
          {signingOut ? "Signing out…" : "Sign Out & Switch Account"}
        </button>
      </section>
    </div>
  );
}
