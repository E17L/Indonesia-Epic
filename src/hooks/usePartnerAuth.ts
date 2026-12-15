"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { PartnerRegistrationInput } from "@/server/domain/partner-schemas";
import { loginWithPasswordRequest, logoutSessionRequest } from "@/services/auth/auth-api";
import {
  acceptPartnerInviteApi,
  registerPartnerAgencyApi,
} from "@/services/partner/partner-hub-api";

export function usePartnerLogin() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setSubmitting(true);
      setErrorMessage(null);
      try {
        await loginWithPasswordRequest({ email, password, portalScope: "partner" });
        router.replace("/partner");
        router.refresh();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Sign-in failed");
      } finally {
        setSubmitting(false);
      }
    },
    [router],
  );

  return { signIn, submitting, errorMessage };
}

export function usePartnerOnboarding() {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedAgencyCode, setSubmittedAgencyCode] = useState<string | null>(null);

  const submitApplication = useCallback(async (input: PartnerRegistrationInput) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await registerPartnerAgencyApi(input);
      setSubmittedAgencyCode(res.agencyCode);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Application failed");
    } finally {
      setSubmitting(false);
    }
  }, []);

  return { submitApplication, submitting, errorMessage, submittedAgencyCode };
}

export function useAcceptPartnerInvite(token: string) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [acceptedCompany, setAcceptedCompany] = useState<string | null>(null);

  const acceptInvite = useCallback(
    async (input: { fullName: string; phone: string; password: string }) => {
      setSubmitting(true);
      setErrorMessage(null);
      try {
        const res = await acceptPartnerInviteApi({
          token,
          fullName: input.fullName,
          phone: input.phone.trim() || null,
          password: input.password,
        });
        setAcceptedCompany(res.companyName);
        router.refresh();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Unable to accept invitation");
      } finally {
        setSubmitting(false);
      }
    },
    [router, token],
  );

  return { acceptInvite, submitting, errorMessage, acceptedCompany };
}

export function usePartnerSignOut() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await logoutSessionRequest();
      router.replace("/partner/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [router]);

  return { signOut, signingOut };
}
