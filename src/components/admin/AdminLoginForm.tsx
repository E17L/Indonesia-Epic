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
    <div className="auth-center">
      <section className="surface-panel auth-card" aria-labelledby="admin-login-heading">
        <span className="badge badge-brand">Operations &amp; Finance</span>
        <h1 id="admin-login-heading" className="panel-heading">
          Admin Sign In
        </h1>
        <p className="panel-subtitle">
          Restricted to authorized operations and finance administrators.
        </p>

        <form onSubmit={handleSubmit} className="form-stack">
          {errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {errorMessage}
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">Work Email</span>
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
            {submitting ? "Signing in…" : "Sign In"}
          </button>
        </form>
      </section>
    </div>
  );
}
