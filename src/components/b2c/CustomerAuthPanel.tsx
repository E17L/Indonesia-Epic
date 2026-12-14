"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useCustomerAuth } from "@/hooks/useCustomerAccount";

export function CustomerAuthPanel() {
  const t = useTranslations("account");
  const auth = useCustomerAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (auth.mode === "signin") {
      await auth.signIn(email, password);
    } else {
      await auth.register({ fullName, email, phone, password });
    }
  }

  return (
    <div className="auth-center">
      <section className="surface-panel auth-card" aria-labelledby="customer-auth-heading">
        <h1 id="customer-auth-heading" className="panel-heading">
          {t("authTitle")}
        </h1>
        <p className="panel-subtitle">{t("authSubtitle")}</p>

        <div className="btn-row surface-panel-spaced">
          <button
            type="button"
            className={`btn btn-sm ${auth.mode === "signin" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => auth.setMode("signin")}
          >
            {t("signInTab")}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${auth.mode === "register" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => auth.setMode("register")}
          >
            {t("registerTab")}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-stack">
          {auth.errorMessage ? (
            <div role="alert" className="alert-banner alert-error">
              {auth.errorMessage}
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

          <button type="submit" className="btn btn-primary" disabled={auth.submitting}>
            {auth.mode === "signin"
              ? auth.submitting
                ? t("signingIn")
                : t("signInBtn")
              : auth.submitting
                ? t("registering")
                : t("registerBtn")}
          </button>
        </form>
      </section>
    </div>
  );
}
