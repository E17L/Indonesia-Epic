import type { ApiErrorEnvelope } from "@/server/http/api-response";

export interface AuthenticatedUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: string;
  partnerAgencyId: string | null;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function loginWithPasswordRequest(input: {
  email: string;
  password: string;
  portalScope: "b2c" | "partner" | "admin";
}): Promise<AuthenticatedUserSummary> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Sign-in failed"));
  }

  const data = (await response.json()) as { user: AuthenticatedUserSummary };
  return data.user;
}

export async function logoutSessionRequest(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Sign-out failed"));
  }
}
