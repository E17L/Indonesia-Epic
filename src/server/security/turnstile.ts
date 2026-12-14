import "server-only";
import { serverEnv } from "@/server/config/env";
import { DomainError } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";

export type TurnstileVerifier = (token: string | null | undefined, remoteIp?: string | null) => Promise<boolean>;

let customVerifierForTests: TurnstileVerifier | null = null;

export function setTurnstileVerifierForTests(verifier: TurnstileVerifier | null): void {
  customVerifierForTests = verifier;
}

/**
 * Verifies a Cloudflare Turnstile token (`ADR-10`, `R3`).
 * When `TURNSTILE_SECRET_KEY` is unset (local dev/CI), passes unless overridden in tests.
 */
export async function assertValidTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null,
): Promise<void> {
  if (customVerifierForTests) {
    const ok = await customVerifierForTests(token, remoteIp);
    if (!ok) throw new DomainError("CAPTCHA_FAILED", "Security verification failed");
    return;
  }

  const secret = serverEnv().TURNSTILE_SECRET_KEY;
  if (!secret) {
    return;
  }

  if (!token || !token.trim()) {
    throw new DomainError("CAPTCHA_FAILED", "Security verification token is required");
  }

  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token.trim());
  if (remoteIp) form.set("remoteip", remoteIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(5_000),
  });

  if (!response.ok) {
    logger.warn("security.turnstile_http_error", { status: response.status });
    throw new DomainError("CAPTCHA_FAILED", "Unable to verify security challenge");
  }

  const result = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
  if (!result.success) {
    logger.warn("security.turnstile_rejected", { codes: result["error-codes"] ?? [] });
    throw new DomainError("CAPTCHA_FAILED", "Security verification failed");
  }
}
