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
      <div className="auth-center">
        <section className="surface-panel auth-card form-stack">
          <span className="badge badge-ok">Application Received</span>
          <h1 className="panel-heading">Partner Application Pending Review</h1>
          <p>
            Your agency reference code is{" "}
            <code className="mono-code">{onboarding.submittedAgencyCode}</code>. Our operations
            team will verify your business details and email you once your account is approved.
          </p>
          <Link href="/partner/login" className="btn btn-secondary">
            Return to Partner Sign In
          </Link>
        </section>
      </div>
    );
  }

  return (
    <section className="section">
      <div className="container prose">
        <div className="surface-panel form-stack">
          <div>
            <span className="badge badge-brand">B2B Onboarding</span>
            <h1 className="panel-heading">Travel Agency Partner Registration</h1>
            <p className="panel-subtitle">
              Approved partners gain isolated tier discounts, sub-user agent accounts, and shared
              departure capacity.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="form-stack">
            {onboarding.errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {onboarding.errorMessage}
              </div>
            ) : null}

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Agency Brand Name</span>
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
                <span className="field-label">Legal Entity Name (PT / CV, Optional)</span>
                <input
                  type="text"
                  maxLength={255}
                  className="input"
                  value={legalBusinessName}
                  onChange={(e) => setLegalBusinessName(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Business License / NIB (Optional)</span>
                <input
                  type="text"
                  maxLength={100}
                  className="input"
                  value={businessLicenseNumber}
                  onChange={(e) => setBusinessLicenseNumber(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Tax ID / NPWP (Optional)</span>
                <input
                  type="text"
                  maxLength={50}
                  className="input"
                  value={taxIdNpwp}
                  onChange={(e) => setTaxIdNpwp(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Official Finance / Operations Email</span>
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
                <span className="field-label">Official Phone / WhatsApp</span>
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
              <span className="field-label">Office Address (Optional)</span>
              <input
                type="text"
                maxLength={1000}
                className="input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Primary Agency Admin Full Name</span>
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
                <span className="field-label">Primary Admin Login Email</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  className="input"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </label>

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
            </div>

            <div className="btn-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={onboarding.submitting}
              >
                {onboarding.submitting ? "Submitting…" : "Submit Partner Application"}
              </button>
              <Link href="/partner/login" className="btn btn-secondary">
                Back to Sign In
              </Link>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
