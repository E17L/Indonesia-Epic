"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAcceptPartnerInvite } from "@/hooks/usePartnerAuth";

export function PartnerAcceptInviteForm({ token }: { token: string }) {
  const invite = useAcceptPartnerInvite(token);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await invite.acceptInvite({ fullName, phone, password });
  }

  if (invite.acceptedCompany) {
    return (
      <div className="auth-center">
        <section className="surface-panel auth-card form-stack">
          <span className="badge badge-ok">Account Activated</span>
          <h1 className="panel-heading">Joined {invite.acceptedCompany}</h1>
          <p className="panel-subtitle">
            Your sub-user account is ready. Sign in below to access the B2B Partner Hub.
          </p>
          <Link href="/partner/login" className="btn btn-primary">
            Proceed to Partner Sign In
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="auth-center">
      <section className="surface-panel auth-card" aria-labelledby="accept-invite-heading">
        <span className="badge badge-brand">Agency Team Invitation</span>
        <h1 id="accept-invite-heading" className="panel-heading">
          Activate Your Agent Account
        </h1>

        <form onSubmit={handleSubmit} className="form-stack">
          {invite.errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {invite.errorMessage}
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">Full Name</span>
            <input
              type="text"
              required
              maxLength={255}
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Phone / WhatsApp (Optional)</span>
            <input
              type="tel"
              maxLength={25}
              className="input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Create Password (min. 8 characters)</span>
            <input
              type="password"
              required
              minLength={8}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={invite.submitting}>
            {invite.submitting ? "Activating…" : "Accept Invitation"}
          </button>
        </form>
      </section>
    </div>
  );
}
