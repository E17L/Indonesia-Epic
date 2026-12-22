"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useCustomerAuth } from "@/hooks/useCustomerAccount";
import { Link } from "@/i18n/navigation";
import type { EditorialSplitPhoto } from "./BookingLookupForm";

export function CustomerAuthPanel({
  editorialPhoto,
}: {
  editorialPhoto?: EditorialSplitPhoto | null;
}) {
  const t = useTranslations("account");
  const auth = useCustomerAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);
    if (auth.mode === "signin") {
      await auth.signIn(email, password);
    } else {
      if (password !== confirmPassword) {
        setLocalError(t("passwordMismatch"));
        return;
      }
      await auth.register({ fullName, email, phone, password });
    }
  }

  const displayedError = localError ?? auth.errorMessage;

  return (
    <section className="section section-surface">
      <div className="container editorial-split editorial-split-auth">
        <section className="editorial-split-form" aria-labelledby="customer-auth-heading">
          <h1 id="customer-auth-heading" className="split-form-heading">
            {auth.mode === "signin" ? t("authTitle") : t("registerHeading")}
          </h1>

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={auth.mode === "signin"}
              className={auth.mode === "signin" ? "auth-tab auth-tab-active" : "auth-tab"}
              onClick={() => {
                setLocalError(null);
                auth.setMode("signin");
              }}
            >
              {t("signInTab")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={auth.mode === "register"}
              className={auth.mode === "register" ? "auth-tab auth-tab-active" : "auth-tab"}
              onClick={() => {
                setLocalError(null);
                auth.setMode("register");
              }}
            >
              {t("registerTab")}
            </button>
          </div>

          <form key={auth.mode} onSubmit={handleSubmit} className="form-stack auth-form-panel">
            {displayedError ? (
              <div role="alert" className="alert-banner alert-error">
                {displayedError}
              </div>
            ) : null}

            {auth.verificationNotice ? (
              <div role="status" className="alert-banner alert-success">
                {t("verifyEmailNotice")}
              </div>
            ) : null}

            {auth.mode === "register" ? (
              <label className="field">
                <span className="field-label">{t("fullNameLabel")}</span>
                <input
                  type="text"
                  required
                  maxLength={255}
                  autoComplete="name"
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </label>
            ) : null}

            <label className="field">
              <span className="field-label">{t("emailLabel")}</span>
              <input
                type="email"
                required
                maxLength={255}
                placeholder="you@example.com"
                autoComplete="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            {auth.mode === "register" ? (
              <label className="field">
                <span className="field-label">{t("phoneLabel")}</span>
                <input
                  type="tel"
                  maxLength={25}
                  autoComplete="tel"
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            ) : null}

            <label className="field">
              <span className="field-label">{t("passwordLabel")}</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete={auth.mode === "signin" ? "current-password" : "new-password"}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {auth.mode === "register" ? (
              <label className="field">
                <span className="field-label">{t("confirmPasswordLabel")}</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </label>
            ) : null}

            <button type="submit" className="btn btn-primary btn-full" disabled={auth.submitting}>
              {auth.mode === "signin"
                ? auth.submitting
                  ? t("signingIn")
                  : t("signInBtn")
                : auth.submitting
                  ? t("registering")
                  : t("registerBtn")}
            </button>

            <Link href="/bookings/lookup" className="section-link">
              {t("findGuestBooking")} →
            </Link>
          </form>
        </section>

        {editorialPhoto ? (
          <div className="auth-photo-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={editorialPhoto.url}
              alt={editorialPhoto.alt}
              width={editorialPhoto.width}
              height={editorialPhoto.height}
              className="card-overlay-media"
            />
            <div className="card-overlay-scrim" aria-hidden="true" />
            <div className="auth-photo-caption">{editorialPhoto.caption}</div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
