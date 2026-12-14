"use client";

import { useCallback, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { loginWithPasswordRequest, logoutSessionRequest } from "@/services/auth/auth-api";
import {
  linkGuestBookingsApi,
  registerCustomerAccountApi,
} from "@/services/b2c/customer-bookings-api";

export function useCustomerAuth() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState(false);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setSubmitting(true);
      setErrorMessage(null);
      try {
        await loginWithPasswordRequest({ email, password, portalScope: "b2c" });
        router.refresh();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Sign-in failed");
      } finally {
        setSubmitting(false);
      }
    },
    [router],
  );

  const register = useCallback(
    async (input: { fullName: string; email: string; phone: string; password: string }) => {
      setSubmitting(true);
      setErrorMessage(null);
      setVerificationNotice(false);
      try {
        const res = await registerCustomerAccountApi({
          fullName: input.fullName,
          email: input.email,
          phone: input.phone.trim() || null,
          password: input.password,
        });
        if (res.requiresEmailConfirmation) {
          setVerificationNotice(true);
          setMode("signin");
        }
        router.refresh();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Registration failed");
      } finally {
        setSubmitting(false);
      }
    },
    [router],
  );

  const signOut = useCallback(async () => {
    setSubmitting(true);
    try {
      await logoutSessionRequest();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }, [router]);

  return {
    mode,
    setMode,
    submitting,
    errorMessage,
    verificationNotice,
    signIn,
    register,
    signOut,
  };
}

export function useLinkGuestBookings() {
  const router = useRouter();
  const [linking, setLinking] = useState(false);
  const [linkedCount, setLinkedCount] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const linkBookings = useCallback(async () => {
    setLinking(true);
    setErrorMessage(null);
    setLinkedCount(null);
    try {
      const res = await linkGuestBookingsApi();
      setLinkedCount(res.linkedCount);
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to link guest bookings");
    } finally {
      setLinking(false);
    }
  }, [router]);

  return { linking, linkedCount, errorMessage, linkBookings };
}
