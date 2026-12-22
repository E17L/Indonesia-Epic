"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { usePartnerLogin } from "@/hooks/usePartnerAuth";

export function PartnerLoginForm() {
  const { signIn, submitting, errorMessage } = usePartnerLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await signIn(email, password);
  }

  return (
    <section className="section section-surface portal-auth-page">
      <div className="container editorial-split editorial-split-auth">
        <section className="editorial-split-form" aria-labelledby="partner-login-heading">
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">B2B Partner Hub</span>
          </div>
          <h1 id="partner-login-heading" className="split-form-heading">
            Partner agency sign in
          </h1>
          <p className="muted-copy">
            Access confidential net contract rates, live shared departure seats, and agency
            reservations.
          </p>

          <form onSubmit={handleSubmit} className="form-stack">
            {errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {errorMessage}
              </div>
            ) : null}

            <label className="field">
              <span className="field-label">Agency staff email</span>
              <input
                type="email"
                required
                placeholder="agent@agency.com"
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
              {submitting ? "Signing in…" : "Sign in to Partner Hub"}
            </button>

            <p className="panel-note">
              New travel agency partner?{" "}
              <Link href="/partner/register" className="section-link">
                Apply for B2B access{" "}
                <span className="link-arrow" aria-hidden="true">
                  →
                </span>
              </Link>
            </p>
          </form>
        </section>

        <aside className="portal-auth-showcase" aria-label="Partner Hub highlights">
          <span className="footer-accent-bar" aria-hidden="true" />
          <p className="portal-showcase-eyebrow">Indonesia Epic · Trade Desk</p>
          <h2 className="portal-showcase-title">
            Isolated net rates backed by live departure inventory.
          </h2>
          <ul className="portal-showcase-list">
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Confidential tier &amp; agency contract pricing never shown on B2C</span>
            </li>
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Instant DOKU payment or 24-hour manual bank-transfer seat holds</span>
            </li>
            <li>
              <span className="portal-showcase-check" aria-hidden="true">
                ✓
              </span>
              <span>Role-based sub-user accounts, commercial invoices &amp; official receipts</span>
            </li>
          </ul>
        </aside>
      </div>
    </section>
  );
}
