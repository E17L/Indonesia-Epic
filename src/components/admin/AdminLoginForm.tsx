"use client";

import { useState, type FormEvent } from "react";
import { useAdminLogin } from "@/hooks/useAdminAuth";

export function AdminLoginForm() {
  const { signIn, submitting, errorMessage } = useAdminLogin("/admin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await signIn(email, password);
  }

  return (
    <section className="section section-surface portal-auth-page">
      <div className="container editorial-split editorial-split-auth">
        <section className="editorial-split-form" aria-labelledby="admin-login-heading">
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Operations &amp; Finance</span>
          </div>
          <h1 id="admin-login-heading" className="split-form-heading">
            Admin sign in
          </h1>
          <p className="muted-copy">
            Restricted to authorized Indonesia Epic operations and finance administrators.
          </p>

          <form onSubmit={handleSubmit} className="form-stack">
            {errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {errorMessage}
              </div>
            ) : null}

            <label className="field">
              <span className="field-label">Work email</span>
              <input
                type="email"
                required
                placeholder="ops@indonesiaepic.com"
                autoComplete="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Password</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="current-password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in to Operations"}
            </button>
          </form>
        </section>

        <aside className="portal-auth-showcase" aria-label="Operations dashboard capabilities">
          <span className="footer-accent-bar" aria-hidden="true" />
          <p className="portal-showcase-eyebrow">Indonesia Epic · Control Room</p>
          <h2 className="portal-showcase-title">
            Unified B2C &amp; B2B inventory, settlements, and audit control.
          </h2>
          <ul className="portal-showcase-list">
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Shared departure schedules, capacity drift checks &amp; CSV manifests</span>
            </li>
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Partner agency approvals, tier pricing &amp; manual wire verification</span>
            </li>
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Partial/full refund ledger with immutable actor audit logging</span>
            </li>
          </ul>
        </aside>
      </div>
    </section>
  );
}
