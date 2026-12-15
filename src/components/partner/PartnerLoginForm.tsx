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
    <div className="auth-center">
      <section className="surface-panel auth-card" aria-labelledby="partner-login-heading">
        <span className="badge badge-brand">B2B Partner Hub</span>
        <h1 id="partner-login-heading" className="panel-heading">
          Partner Agency Sign In
        </h1>
        <p className="panel-subtitle">
          Access confidential net contract rates, shared seat inventory, and agency bookings.
        </p>

        <form onSubmit={handleSubmit} className="form-stack">
          {errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {errorMessage}
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">Agency Staff Email</span>
            <input
              type="email"
              required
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

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign In to Partner Hub"}
          </button>

          <p className="panel-note">
            New travel agency partner?{" "}
            <Link href="/partner/register" className="section-link">
              Apply for B2B Partner Access →
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}
