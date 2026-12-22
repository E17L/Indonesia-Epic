import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const revalidatePayloadSchema = z
  .object({
    contentType: z.enum(["package", "destination", "post", "promotion", "all"]),
    slug: z
      .string()
      .trim()
      .max(255)
      .regex(/^[a-z0-9-]+$/i, "Invalid slug")
      .optional()
      .nullable(),
    wpId: z.union([z.string().trim().max(100), z.number().int().nonnegative().transform(String)]).optional().nullable(),
  })
  .strict();

export type RevalidatePayload = z.infer<typeof revalidatePayloadSchema>;

/** Signs `${timestampSeconds}.${rawBody}` with HMAC-SHA256 (`sha256=<hex>`). */
export function signRevalidateWebhook(secret: string, timestampSeconds: number, rawBody: string): string {
  const mac = createHmac("sha256", secret).update(`${timestampSeconds}.${rawBody}`).digest("hex");
  return `sha256=${mac}`;
}

export type WebhookVerificationResult =
  | { ok: true }
  | { ok: false; reason: "MISSING_HEADERS" | "INVALID_TIMESTAMP" | "TIMESTAMP_OUT_OF_WINDOW" | "INVALID_SIGNATURE" };

/**
 * Constant-time HMAC-SHA256 verification with replay-window enforcement (FR-01, NFR 4.2).
 */
export function verifyRevalidateWebhook(input: {
  secret: string;
  previousSecret?: string | null;
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  maxSkewSeconds: number;
  nowMs?: number;
}): WebhookVerificationResult {
  const { secret, previousSecret, rawBody, signatureHeader, timestampHeader, maxSkewSeconds } =
    input;
  if (!signatureHeader || !timestampHeader) {
    return { ok: false, reason: "MISSING_HEADERS" };
  }

  if (!/^\d{9,12}$/.test(timestampHeader.trim())) {
    return { ok: false, reason: "INVALID_TIMESTAMP" };
  }
  const timestampSeconds = Number(timestampHeader.trim());
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > maxSkewSeconds) {
    return { ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" };
  }

  const providedHex = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }

  const candidateSecrets = [secret, ...(previousSecret ? [previousSecret] : [])];
  const providedBuf = Buffer.from(providedHex.toLowerCase(), "hex");
  const signedMessage = `${timestampSeconds}.${rawBody}`;

  const matched = candidateSecrets.some((candidate) => {
    const expectedHex = createHmac("sha256", candidate).update(signedMessage).digest("hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    return providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);
  });

  if (!matched) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }

  return { ok: true };
}
