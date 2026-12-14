"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { loginWithPasswordRequest, logoutSessionRequest } from "@/services/auth/auth-api";

export function useAdminLogin(redirectPath = "/admin") {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setSubmitting(true);
      setErrorMessage(null);
      try {
        await loginWithPasswordRequest({ email, password, portalScope: "admin" });
        router.replace(redirectPath);
        router.refresh();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Sign-in failed");
      } finally {
        setSubmitting(false);
      }
    },
    [redirectPath, router],
  );

  return { signIn, submitting, errorMessage };
}

export function useSignOut(redirectPath = "/admin/login") {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await logoutSessionRequest();
      router.replace(redirectPath);
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [redirectPath, router]);

  return { signOut, signingOut };
}
