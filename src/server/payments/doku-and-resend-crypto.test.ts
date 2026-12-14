import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { isDomainError } from "@/server/domain/errors";
import {
  renderBookingEmailTemplate,
  verifyResendWebhookSignature,
} from "@/server/email/resend-client";
import {
  computeDokuBodyDigest,
  signDokuPayload,
  verifyDokuWebhookSignature,
} from "@/server/payments/doku-signature";
import {
  assertRateLimit,
  extractClientIp,
  resetInMemoryRateLimits,
} from "@/server/security/rate-limiter";

describe("DOKU Jokul cryptographic signatures (FR-15)", () => {
  const clientId = "BRN-0246-TEST";
  const secretKey = "SK-doku-sandbox-secret-key-2026";
  const requestTarget = "/api/webhooks/doku";
  const body = JSON.stringify({
    order: { invoice_number: "PAY-TRV-20261214-ABC123-1", amount: 4000000 },
    transaction: { status: "SUCCESS" },
  });

  it("verifies a valid HMACSHA256 signature and matching SHA-256 body digest", () => {
    const nowMs = Date.parse("2026-12-14T05:00:00Z");
    const ts = "2026-12-14T05:00:00Z";
    const reqId = "notif-evt-001";
    const sig = signDokuPayload({
      clientId,
      secretKey,
      requestId: reqId,
      requestTimestamp: ts,
      requestTarget,
      rawBody: body,
    });

    const verified = verifyDokuWebhookSignature({
      expectedClientId: clientId,
      secretKey,
      requestTarget,
      rawBody: body,
      clientIdHeader: clientId,
      requestIdHeader: reqId,
      requestTimestampHeader: ts,
      signatureHeader: sig,
      digestHeader: `SHA-256=${computeDokuBodyDigest(body)}`,
      nowMs,
    });

    expect(verified).toEqual({ ok: true, requestId: reqId });
  });

  it("rejects forged secrets, tampered bodies, mismatched client IDs, and stale timestamps", () => {
    const nowMs = Date.parse("2026-12-14T05:00:00Z");
    const ts = "2026-12-14T05:00:00Z";
    const validSig = signDokuPayload({
      clientId,
      secretKey,
      requestId: "notif-evt-002",
      requestTimestamp: ts,
      requestTarget,
      rawBody: body,
    });

    // Wrong secret
    expect(
      verifyDokuWebhookSignature({
        expectedClientId: clientId,
        secretKey: "SK-different-secret-key-0000",
        requestTarget,
        rawBody: body,
        clientIdHeader: clientId,
        requestIdHeader: "notif-evt-002",
        requestTimestampHeader: ts,
        signatureHeader: validSig,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: "INVALID_SIGNATURE" });

    // Tampered body
    expect(
      verifyDokuWebhookSignature({
        expectedClientId: clientId,
        secretKey,
        requestTarget,
        rawBody: body.replace("4000000", "1000"),
        clientIdHeader: clientId,
        requestIdHeader: "notif-evt-002",
        requestTimestampHeader: ts,
        signatureHeader: validSig,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: "INVALID_SIGNATURE" });

    // Client-ID mismatch
    expect(
      verifyDokuWebhookSignature({
        expectedClientId: clientId,
        secretKey,
        requestTarget,
        rawBody: body,
        clientIdHeader: "BRN-OTHER",
        requestIdHeader: "notif-evt-002",
        requestTimestampHeader: ts,
        signatureHeader: validSig,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: "CLIENT_ID_MISMATCH" });

    // Replay window exceeded
    expect(
      verifyDokuWebhookSignature({
        expectedClientId: clientId,
        secretKey,
        requestTarget,
        rawBody: body,
        clientIdHeader: clientId,
        requestIdHeader: "notif-evt-002",
        requestTimestampHeader: ts,
        signatureHeader: validSig,
        nowMs: nowMs + 10 * 60 * 1000,
      }),
    ).toEqual({ ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" });
  });
});

describe("Resend / Svix webhook verification & localized templates (FR-17)", () => {
  const rawKey = Buffer.from("resend-svix-signing-key-2026-test").toString("base64");
  const webhookSecret = `whsec_${rawKey}`;

  it("verifies valid Svix v1 signatures and rejects tampered payloads", () => {
    const nowMs = 1_797_000_000_000;
    const tsSec = Math.floor(nowMs / 1000);
    const svixId = "msg_2abc123";
    const rawBody = JSON.stringify({ type: "email.delivered", data: { email_id: "re_999" } });

    const mac = createHmac("sha256", Buffer.from(rawKey, "base64"))
      .update(`${svixId}.${tsSec}.${rawBody}`, "utf8")
      .digest("base64");

    expect(
      verifyResendWebhookSignature({
        webhookSecret,
        rawBody,
        svixId,
        svixTimestamp: String(tsSec),
        svixSignature: `v1,aaaaaaaaaaaa v1,${mac}`,
        nowMs,
      }),
    ).toBe(true);

    expect(
      verifyResendWebhookSignature({
        webhookSecret,
        rawBody: rawBody.replace("re_999", "re_000"),
        svixId,
        svixTimestamp: String(tsSec),
        svixSignature: `v1,${mac}`,
        nowMs,
      }),
    ).toBe(false);
  });

  it("escapes HTML in email templates and localizes en vs id", () => {
    const payload = {
      bookingReference: "TRV-20261214-ABCDEF",
      packageTitle: "Bromo <script>alert(1)</script>",
      departureDate: "2027-05-10",
      returnDate: "2027-05-12",
      adultCount: 2,
      childCount: 1,
      totalAmount: 5_500_000,
      currency: "IDR",
      contactName: 'Budi "Santoso"',
    };

    const enMail = renderBookingEmailTemplate("booking_confirmation", "en", payload);
    const idMail = renderBookingEmailTemplate("booking_confirmation", "id", payload);
    expect(enMail.subject).toContain("Booking Confirmed");
    expect(idMail.subject).toContain("Konfirmasi Pemesanan");
    expect(enMail.html).not.toContain("<script>");
    expect(enMail.html).toContain("&lt;script&gt;");
    expect(enMail.html).toContain("&quot;Santoso&quot;");
  });
});

describe("Fixed-window rate limiter & IP extraction (ADR-10)", () => {
  afterEach(() => {
    resetInMemoryRateLimits();
  });

  it("allows requests up to limit and blocks subsequent requests in the same window", async () => {
    const nowMs = 1_797_000_000_000;
    await assertRateLimit({ namespace: "test", identifier: "203.0.113.9", limit: 2, windowSeconds: 60, nowMs });
    await assertRateLimit({ namespace: "test", identifier: "203.0.113.9", limit: 2, windowSeconds: 60, nowMs });

    let err: unknown;
    try {
      await assertRateLimit({ namespace: "test", identifier: "203.0.113.9", limit: 2, windowSeconds: 60, nowMs });
    } catch (e) {
      err = e;
    }
    expect(isDomainError(err, "RATE_LIMITED")).toBe(true);

    // Next window allows again
    await expect(
      assertRateLimit({
        namespace: "test",
        identifier: "203.0.113.9",
        limit: 2,
        windowSeconds: 60,
        nowMs: nowMs + 61_000,
      }),
    ).resolves.toBeUndefined();
  });

  it("extracts the first x-forwarded-for client IP", () => {
    const headers = new Headers({ "x-forwarded-for": "198.51.100.42, 10.0.0.1" });
    expect(extractClientIp(headers)).toBe("198.51.100.42");
  });
});
