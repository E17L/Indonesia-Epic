"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { usePartnerOnboarding } from "@/hooks/usePartnerAuth";

export function PartnerRegisterForm() {
  const onboarding = usePartnerOnboarding();

  const [companyName, setCompanyName] = useState("");
  const [legalBusinessName, setLegalBusinessName] = useState("");
  const [businessLicenseNumber, setBusinessLicenseNumber] = useState("");
  const [taxIdNpwp, setTaxIdNpwp] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [adminFullName, setAdminFullName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await onboarding.submitApplication({
      companyName,
      legalBusinessName: legalBusinessName.trim() || null,
      businessLicenseNumber: businessLicenseNumber.trim() || null,
      taxIdNpwp: taxIdNpwp.trim() || null,
      contactEmail,
      contactPhone,
      address: address.trim() || null,
      adminFullName,
      adminEmail,
      password,
    });
  }

  if (onboarding.submittedAgencyCode) {
    return (
      <section className="section section-surface">
        <div className="container return-center">
          <section className="surface-panel return-card form-stack">
            <span className="hero-accent-rule" aria-hidden="true" />
            <div>
              <span className="badge badge-ok">Application received</span>
            </div>
            <h1 className="return-heading">Partner application pending review</h1>
            <p className="muted-copy">
              Our operations team will verify your agency credentials and email you once your
              account and commercial tier are approved.
            </p>
            <div className="return-ref-box">
              <span className="return-ref-label">Agency reference code</span>
              <code className="mono-code">{onboarding.submittedAgencyCode}</code>
            </div>
            <Link href="/partner/login" className="btn btn-primary btn-full">
              Return to partner sign in
            </Link>
          </section>
        </div>
      </section>
    );
  }

  return (
    <section className="section section-surface">
      <div className="container prose">
        <div className="portal-page-header">
          <p className="back-link-row">
            <Link href="/partner/login" className="section-link">
              ← Back to sign in
            </Link>
          </p>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">B2B onboarding</span>
          </div>
          <h1 className="split-form-heading">Travel agency partner registration</h1>
          <p className="muted-copy">
            Approved partners receive isolated tier discounts, team sub-user seats, and live shared
            departure capacity.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="checkout-steps">
          {onboarding.errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {onboarding.errorMessage}
            </div>
          ) : null}

          <section className="checkout-step" aria-labelledby="partner-reg-agency">
            <div className="step-header">
              <span className="step-badge step-badge-mint" aria-hidden="true">
                01
              </span>
              <h2 id="partner-reg-agency" className="step-title">
                Agency credentials
              </h2>
            </div>

            <div className="form-two-col">
              <label className="field">
                <span className="field-label">Agency brand name</span>
                <input
                  type="text"
                  required
                  maxLength={255}
                  className="input"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Legal entity name (PT / CV, optional)</span>
                <input
                  type="text"
                  maxLength={255}
                  className="input"
                  value={legalBusinessName}
                  onChange={(e) => setLegalBusinessName(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Business license / NIB (optional)</span>
                <input
                  type="text"
                  maxLength={100}
                  className="input"
                  value={businessLicenseNumber}
                  onChange={(e) => setBusinessLicenseNumber(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Tax ID / NPWP (optional)</span>
                <input
                  type="text"
                  maxLength={50}
                  className="input"
                  value={taxIdNpwp}
                  onChange={(e) => setTaxIdNpwp(e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="checkout-step" aria-labelledby="partner-reg-contact">
            <div className="step-header">
              <span className="step-badge step-badge-warm" aria-hidden="true">
                02
              </span>
              <h2 id="partner-reg-contact" className="step-title">
                Official finance &amp; operations contact
              </h2>
            </div>

            <div className="form-two-col">
              <label className="field">
                <span className="field-label">Official finance / operations email</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  className="input"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Official phone / WhatsApp</span>
                <input
                  type="tel"
                  required
                  maxLength={25}
                  className="input"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Office address (optional)</span>
              <input
                type="text"
                maxLength={1000}
                className="input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
          </section>

          <section className="checkout-step" aria-labelledby="partner-reg-admin">
            <div className="step-header">
              <span className="step-badge step-badge-warm" aria-hidden="true">
                03
              </span>
              <h2 id="partner-reg-admin" className="step-title">
                Primary agency admin account
              </h2>
            </div>

            <div className="form-two-col">
              <label className="field">
                <span className="field-label">Primary admin full name</span>
                <input
                  type="text"
                  required
                  maxLength={255}
                  className="input"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Primary admin login email</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  className="input"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Password (min. 8 characters)</span>
              <input
                type="password"
                required
                minLength={8}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            <div className="btn-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={onboarding.submitting}
              >
                {onboarding.submitting ? "Submitting…" : "Submit partner application"}
              </button>
              <Link href="/partner/login" className="btn btn-secondary btn-outline-brand">
                Cancel
              </Link>
            </div>
          </section>
        </form>
      </div>
    </section>
  );
}
