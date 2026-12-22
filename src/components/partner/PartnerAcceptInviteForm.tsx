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
      <section className="section section-surface">
        <div className="container return-center">
          <section className="surface-panel return-card form-stack">
            <span className="hero-accent-rule" aria-hidden="true" />
            <div>
              <span className="badge badge-ok">Account activated</span>
            </div>
            <h1 className="return-heading">Joined {invite.acceptedCompany}</h1>
            <p className="muted-copy">
              Your agency staff account is ready. Sign in below to access the B2B Partner Hub.
            </p>
            <Link href="/partner/login" className="btn btn-primary btn-full">
              Proceed to partner sign in
            </Link>
          </section>
        </div>
      </section>
    );
  }

  return (
    <section className="section section-surface">
      <div className="container return-center">
        <section
          className="surface-panel return-card form-stack"
          aria-labelledby="accept-invite-heading"
        >
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Agency invitation</span>
          </div>
          <h1 id="accept-invite-heading" className="return-heading">
            Activate your agent account
          </h1>

          <form onSubmit={handleSubmit} className="form-stack">
            {invite.errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {invite.errorMessage}
              </div>
            ) : null}

            <label className="field">
              <span className="field-label">Full name</span>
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
              <span className="field-label">Phone / WhatsApp (optional)</span>
              <input
                type="tel"
                maxLength={25}
                className="input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Create password (min. 8 characters)</span>
              <input
                type="password"
                required
                minLength={8}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            <button type="submit" className="btn btn-primary btn-full" disabled={invite.submitting}>
              {invite.submitting ? "Activating…" : "Accept invitation"}
            </button>
          </form>
        </section>
      </div>
    </section>
  );
}
