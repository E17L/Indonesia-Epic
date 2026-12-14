import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Computes Base64-encoded SHA-256 digest of a raw JSON body per DOKU Jokul spec. */
export function computeDokuBodyDigest(rawBody: string): string {
  return createHash("sha256").update(rawBody, "utf8").digest("base64");
}

export interface DokuSignatureInput {
  clientId: string;
  secretKey: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody: string;
}

/**
 * Builds DOKU Jokul `HMACSHA256=<base64>` signature header value over:
 * `Client-Id`, `Request-Id`, `Request-Timestamp`, `Request-Target`, and `Digest`.
 */
export function signDokuPayload(input: DokuSignatureInput): string {
  const digest = computeDokuBodyDigest(input.rawBody);
  const component = [
    `Client-Id:${input.clientId}`,
    `Request-Id:${input.requestId}`,
    `Request-Timestamp:${input.requestTimestamp}`,
    `Request-Target:${input.requestTarget}`,
    `Digest:${digest}`,
  ].join("\n");

  const hmacBase64 = createHmac("sha256", input.secretKey)
    .update(component, "utf8")
    .digest("base64");
  return `HMACSHA256=${hmacBase64}`;
}

export type DokuWebhookVerifyResult =
  | { ok: true; requestId: string }
  | {
      ok: false;
      reason:
        | "MISSING_HEADERS"
        | "CLIENT_ID_MISMATCH"
        | "INVALID_TIMESTAMP"
        | "TIMESTAMP_OUT_OF_WINDOW"
        | "DIGEST_MISMATCH"
        | "INVALID_SIGNATURE";
    };

function safeBase64Equal(aBase64: string, bBase64: string): boolean {
  const a = Buffer.from(aBase64, "base64");
  const b = Buffer.from(bBase64, "base64");
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Constant-time cryptographic verification of incoming DOKU HTTP notifications (`FR-15`, `BR-9`).
 */
export function verifyDokuWebhookSignature(input: {
  expectedClientId: string;
  secretKey: string;
  requestTarget: string;
  rawBody: string;
  clientIdHeader: string | null;
  requestIdHeader: string | null;
  requestTimestampHeader: string | null;
  signatureHeader: string | null;
  digestHeader?: string | null;
  maxSkewSeconds?: number;
  nowMs?: number;
}): DokuWebhookVerifyResult {
  const {
    expectedClientId,
    secretKey,
    requestTarget,
    rawBody,
    clientIdHeader,
    requestIdHeader,
    requestTimestampHeader,
    signatureHeader,
    digestHeader,
  } = input;

  if (!clientIdHeader || !requestIdHeader || !requestTimestampHeader || !signatureHeader) {
    return { ok: false, reason: "MISSING_HEADERS" };
  }

  if (clientIdHeader.trim() !== expectedClientId) {
    return { ok: false, reason: "CLIENT_ID_MISMATCH" };
  }

  const parsedTs = Date.parse(requestTimestampHeader.trim());
  if (Number.isNaN(parsedTs)) {
    return { ok: false, reason: "INVALID_TIMESTAMP" };
  }

  const maxSkewMs = (input.maxSkewSeconds ?? 300) * 1000;
  const nowMs = input.nowMs ?? Date.now();
  if (Math.abs(nowMs - parsedTs) > maxSkewMs) {
    return { ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" };
  }

  const computedDigest = computeDokuBodyDigest(rawBody);
  if (digestHeader) {
    const cleanDigest = digestHeader.trim().replace(/^SHA-256=/i, "");
    if (!safeBase64Equal(cleanDigest, computedDigest)) {
      return { ok: false, reason: "DIGEST_MISMATCH" };
    }
  }

  const rawSig = signatureHeader.trim();
  if (!/^HMACSHA256=/i.test(rawSig)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  const providedBase64 = rawSig.replace(/^HMACSHA256=/i, "");
  const expectedFull = signDokuPayload({
    clientId: expectedClientId,
    secretKey,
    requestId: requestIdHeader.trim(),
    requestTimestamp: requestTimestampHeader.trim(),
    requestTarget,
    rawBody,
  });
  const expectedBase64 = expectedFull.replace(/^HMACSHA256=/, "");

  if (!safeBase64Equal(providedBase64, expectedBase64)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }

  return { ok: true, requestId: requestIdHeader.trim() };
}
