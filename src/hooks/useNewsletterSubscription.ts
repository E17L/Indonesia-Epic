"use client";

import { useState } from "react";
import type { AppLocale } from "@/i18n/routing";
import { subscribeNewsletterApi } from "@/services/b2c/newsletter-api";

export type NewsletterStatus = "idle" | "submitting" | "subscribed" | "already_subscribed" | "error";

export function useNewsletterSubscription(locale: AppLocale, source: string) {
  const [email, setEmail] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [status, setStatus] = useState<NewsletterStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function submit() {
    setStatus("submitting");
    setErrorMessage(null);
    try {
      const res = await subscribeNewsletterApi({
        email,
        locale,
        source,
        companyWebsite: companyWebsite || undefined,
      });
      setStatus(res.alreadySubscribed ? "already_subscribed" : "subscribed");
      setEmail("");
    } catch (err) {
      setStatus("error");
      setErrorMessage(err instanceof Error ? err.message : "Unable to subscribe right now");
    }
  }

  return {
    email,
    setEmail,
    companyWebsite,
    setCompanyWebsite,
    status,
    submitting: status === "submitting",
    errorMessage,
    submit,
  };
}
