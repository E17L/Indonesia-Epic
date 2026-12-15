import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import { signRevalidateWebhook, verifyRevalidateWebhook } from "@/server/cms/revalidate-webhook";
import { sanitizeCmsHtml } from "@/server/cms/sanitize-html";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import { setEmailTransportForTests } from "@/server/email/resend-client";
import { redactSensitive } from "@/server/observability/logger";
import { setDokuGatewayForTests } from "@/server/payments/doku-client";
import { computeDokuBodyDigest, signDokuPayload } from "@/server/payments/doku-signature";
import {
  decryptPiiField,
  encryptPiiField,
  maskSensitiveIdentifier,
} from "@/server/security/pii-crypto";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { buildSecurityHeaders } from "@/server/security/security-headers";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import {
  formatScheduleManifestCsv,
  reconcileScheduleCapacityDrift,
  type AdminScheduleManifestDto,
} from "@/server/services/admin-operations-service";
import { reviewAdminPartnerAgency } from "@/server/services/admin-partner-service";
import { setAuthIdentityCreatorForTests } from "@/server/services/auth-service";
import { initiateB2cCheckout } from "@/server/services/checkout-service";
import { generateB2cBookingDocumentPdf } from "@/server/services/document-pdf-service";
import { processDokuWebhook } from "@/server/services/doku-webhook-service";
import {
  createPartnerHubBooking,
  registerPartnerAgency,
} from "@/server/services/partner-hub-service";
import {
  createTestDb,
  insertSchedule,
  tierByName,
  type TestDb,
} from "../support/db";

const SRC_DIR = fileURLToPath(new URL("../../src", import.meta.url));

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

function percentile95(samplesMs: number[]): number {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx] ?? 0;
}

let t: TestDb;
let db: Db;
let opsAdmin: SessionUser;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;

  const [adminRow] = await db
    .insert(schema.users)
    .values({
      email: "ops-p9@indonesiaepic.test",
      fullName: "Ops Certification Admin P9",
      role: "super_admin",
      isActive: true,
    })
    .returning();

  opsAdmin = {
    id: adminRow!.id,
    email: adminRow!.email,
    fullName: adminRow!.fullName,
    role: "super_admin",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
  };
});

beforeEach(() => {
  resetServerEnvCache();
  resetInMemoryRateLimits();
  setTurnstileVerifierForTests(async () => true);
  setAuthIdentityCreatorForTests(async () => ({
    authUserId: randomUUID(),
    emailConfirmedAt: new Date().toISOString(),
  }));
  setDokuGatewayForTests(async (input) => ({
    paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
    providerReference: `DOKU-${input.invoiceNumber}`,
  }));
  setEmailTransportForTests(async () => ({ providerMessageId: `re_p9_${randomUUID()}` }));
});

afterEach(() => {
  setTurnstileVerifierForTests(null);
  setAuthIdentityCreatorForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  resetServerEnvCache();
  resetInMemoryRateLimits();
});

afterAll(async () => t?.close());

describe("Phase 9 — Launch Hardening, 60-Way Concurrent Checkout Load & Security Scans", () => {
  it("Criterion 1: sustains 60 concurrent mixed B2C + B2B full checkouts with p95 < 800 ms, exact capacity ceiling, and zero capacity drift", async () => {
    const goldTier = await tierByName(db, "Gold");
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 25,
      publicPriceAdult: 2_800_000,
      publicPriceChild: 1_900_000,
    });

    const reg = await registerPartnerAgency(
      db,
      {
        companyName: "Archipelago Load Partner P9",
        contactEmail: "load-partner@p9.test",
        contactPhone: "+628117776655",
        adminFullName: "Load Partner Admin",
        adminEmail: "admin-load@p9.test",
        password: "StrongPassword123!",
      },
      { clientIp: "198.51.100.200" },
    );
    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "approved",
      tierId: goldTier.id,
      reason: "Approved for 60-checkout load test",
    });

    const [partnerStaffRow] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "admin-load@p9.test"));
    const partnerActor: SessionUser = {
      id: partnerStaffRow!.id,
      email: partnerStaffRow!.email,
      fullName: partnerStaffRow!.fullName,
      role: partnerStaffRow!.role,
      partnerAgencyId: partnerStaffRow!.partnerAgencyId,
      isActive: true,
      emailVerifiedAt: partnerStaffRow!.emailVerifiedAt,
    };

    // Launch 60 mixed B2C + B2B checkouts across a 20-connection concurrent worker pool
    // competing for 25 shared seats (mirrors PgBouncer transaction-pooler concurrency on single-threaded PGlite WASM).
    const TOTAL_CHECKOUTS = 60;
    const CONCURRENCY_POOL_SIZE = 20;
    const durationsMs: number[] = [];
    const outcomes: Array<"reserved" | "sold_out"> = [];
    let cursor = 0;

    async function runOneCheckout(idx: number): Promise<void> {
      const start = performance.now();
      try {
        if (idx % 3 === 0) {
          // 20 B2B checkouts
          await createPartnerHubBooking(
            db,
            partnerActor,
            {
              scheduleId: schedule.id,
              adultCount: 1,
              childCount: 0,
              paymentMethod: "doku",
              agencyBookingRef: `P9-B2B-${idx}`,
              contact: {
                name: `B2B Traveler ${idx}`,
                email: `b2b-load-${idx}@traveler.test`,
                phone: "+6281200009999",
              },
              participants: [{ fullName: `B2B Traveler ${idx}`, participantType: "adult" }],
            },
            { partnerOrigin: "http://partner.localhost:3000" },
          );
        } else {
          // 40 B2C checkouts
          await initiateB2cCheckout(
            db,
            {
              scheduleId: schedule.id,
              adultCount: 1,
              childCount: 0,
              locale: "en",
              contact: {
                name: `B2C Traveler ${idx}`,
                email: `b2c-load-${idx}@traveler.test`,
                phone: "+6281300008888",
              },
              participants: [{ fullName: `B2C Traveler ${idx}`, participantType: "adult" }],
            },
            {
              actor: null,
              clientIp: `203.0.113.${(idx % 200) + 10}`,
              publicOrigin: "http://localhost:3000",
            },
          );
        }
        durationsMs.push(performance.now() - start);
        outcomes.push("reserved");
      } catch (err) {
        durationsMs.push(performance.now() - start);
        if (isDomainError(err, "CAPACITY_EXCEEDED_OR_UNAVAILABLE")) {
          outcomes.push("sold_out");
          return;
        }
        throw err;
      }
    }

    await Promise.all(
      Array.from({ length: CONCURRENCY_POOL_SIZE }, async () => {
        while (cursor < TOTAL_CHECKOUTS) {
          const idx = cursor++;
          await runOneCheckout(idx);
        }
      }),
    );

    const reservedCount = outcomes.filter((o) => o === "reserved").length;
    const soldOutCount = outcomes.filter((o) => o === "sold_out").length;
    const p95Ms = percentile95(durationsMs);

    expect(outcomes).toHaveLength(TOTAL_CHECKOUTS);
    expect(reservedCount).toBe(25);
    expect(soldOutCount).toBe(35);
    expect(p95Ms).toBeLessThan(800);

    const [updatedSchedule] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    expect(updatedSchedule?.reservedSlots).toBe(25);

    const driftReport = await reconcileScheduleCapacityDrift(db, opsAdmin.id);
    expect(driftReport.healthy).toBe(true);
    expect(driftReport.driftCount).toBe(0);
  });

  it("Criterion 2: passes OWASP HTTP header, WordPress HMAC secret rotation, CSV injection, PII encryption/redaction, XSS sanitization, and client-bundle secret leak scans", () => {
    // 1. OWASP HTTP security headers
    const prodPortalHeaders = buildSecurityHeaders({
      isProduction: true,
      isPrivatePortalOrApi: true,
    });
    expect(prodPortalHeaders["X-Content-Type-Options"]).toBe("nosniff");
    expect(prodPortalHeaders["X-Frame-Options"]).toBe("DENY");
    expect(prodPortalHeaders["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(prodPortalHeaders["Strict-Transport-Security"]).toContain("max-age=63072000");
    expect(prodPortalHeaders["X-Robots-Tag"]).toBe("noindex, nofollow, noarchive");
    expect(prodPortalHeaders["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(prodPortalHeaders["Content-Security-Policy"]).toContain("object-src 'none'");

    const publicDevHeaders = buildSecurityHeaders({
      isProduction: false,
      isPrivatePortalOrApi: false,
    });
    expect(publicDevHeaders["X-Robots-Tag"]).toBeUndefined();
    expect(publicDevHeaders["Strict-Transport-Security"]).toBeUndefined();

    // 2. Zero-downtime WordPress HMAC secret rotation
    const newSecret = "wp-hmac-new-rotated-secret-2026-abc";
    const oldSecret = "wp-hmac-old-previous-secret-2026-xyz";
    const ts = 1_797_000_000;
    const body = JSON.stringify({ contentType: "package", slug: "bromo-sunrise", wpId: 101 });

    const sigWithOld = signRevalidateWebhook(oldSecret, ts, body);
    const sigWithNew = signRevalidateWebhook(newSecret, ts, body);
    const sigWithRogue = signRevalidateWebhook("rogue-attacker-secret-0000000", ts, body);

    expect(
      verifyRevalidateWebhook({
        secret: newSecret,
        previousSecret: oldSecret,
        rawBody: body,
        signatureHeader: sigWithOld,
        timestampHeader: String(ts),
        maxSkewSeconds: 300,
        nowMs: ts * 1000,
      }).ok,
    ).toBe(true);

    expect(
      verifyRevalidateWebhook({
        secret: newSecret,
        previousSecret: oldSecret,
        rawBody: body,
        signatureHeader: sigWithNew,
        timestampHeader: String(ts),
        maxSkewSeconds: 300,
        nowMs: ts * 1000,
      }).ok,
    ).toBe(true);

    expect(
      verifyRevalidateWebhook({
        secret: newSecret,
        previousSecret: oldSecret,
        rawBody: body,
        signatureHeader: sigWithRogue,
        timestampHeader: String(ts),
        maxSkewSeconds: 300,
        nowMs: ts * 1000,
      }).ok,
    ).toBe(false);

    // 3. OWASP CSV Formula Injection neutralization while preserving +62 phone numbers
    const syntheticManifest: AdminScheduleManifestDto = {
      schedule: {
        id: randomUUID(),
        wpPackageId: "101",
        packageSlug: "bromo-sunrise",
        packageTitle: "Bromo Sunrise",
        departureDate: "2027-06-01",
        returnDate: "2027-06-03",
        bookingCutoffAt: "2027-05-30T10:00:00.000Z",
        capacity: 10,
        reservedSlots: 1,
        status: "active",
      },
      summary: { totalConfirmedPax: 1, b2cPax: 1, b2bPax: 0, adultPax: 1, childPax: 0 },
      participants: [
        {
          participantId: randomUUID(),
          fullName: "=CMD|' /C calc'!A0",
          participantType: "adult",
          identityNumber: "@SUM(1+1)",
          specialRequests: "-2+3+HYPERLINK(\"http://evil.invalid\")",
          bookingId: randomUUID(),
          bookingReference: "TRV-20261215-CSVTST",
          bookingStatus: "completed",
          bookingChannel: "b2c_guest",
          channelOriginLabel: "B2C Guest",
          partnerAgencyName: null,
          partnerAgencyCode: null,
          agencyBookingRef: null,
          leadContactName: "+cmd|' /C notepad'!A0",
          leadContactPhone: "+6281211112222",
        },
      ],
    };

    const csv = formatScheduleManifestCsv(syntheticManifest);
    expect(csv).toContain("'=CMD|' /C calc'!A0");
    expect(csv).toContain("'@SUM(1+1)");
    expect(csv).toContain('"\'-2+3+HYPERLINK(""http://evil.invalid"")"');
    expect(csv).toContain("'+cmd|' /C notepad'!A0");
    // Legitimate international phone numbers are NOT corrupted
    expect(csv).toContain(",+6281211112222");

    // 4. PII AES-256-GCM encryption + tamper detection + log redaction (R12)
    const aesKey = randomBytes(32);
    const rawKtp = "3174051208900003";
    const cipherText = encryptPiiField(rawKtp, aesKey);
    expect(cipherText).not.toContain(rawKtp);
    expect(cipherText?.startsWith("enc:v1:")).toBe(true);
    expect(decryptPiiField(cipherText, aesKey)).toBe(rawKtp);
    expect(maskSensitiveIdentifier(rawKtp)).toBe("********0003");

    // Tampering with GCM ciphertext must throw authentication error
    const tampered = `${cipherText!.slice(0, -2)}AA`;
    expect(() => decryptPiiField(tampered, aesKey)).toThrow();

    const redacted = redactSensitive({
      fullName: "Budi Santoso",
      identityNumber: rawKtp,
      identity_number: rawKtp,
      passport: "X998877",
      ktp: rawKtp,
      taxIdNpwp: "01.234.567.8-901.000",
      authorization: "Bearer secret-jwt",
      cookie: "sb-access-token=xyz",
      apiKey: "re_live_secret",
    }) as Record<string, string>;

    expect(redacted.fullName).toBe("Budi Santoso");
    expect(redacted.identityNumber).toBe("[REDACTED]");
    expect(redacted.identity_number).toBe("[REDACTED]");
    expect(redacted.passport).toBe("[REDACTED]");
    expect(redacted.ktp).toBe("[REDACTED]");
    expect(redacted.taxIdNpwp).toBe("[REDACTED]");
    expect(redacted.authorization).toBe("[REDACTED]");
    expect(redacted.cookie).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");

    // 5. CMS XSS Sanitizer review
    const dirtyHtml = `<p onclick="alert(1)">Mount Bromo</p><script>fetch('https://evil')</script><iframe src="https://evil"></iframe><a href="javascript:alert(2)">Click</a>`;
    const cleanHtml = sanitizeCmsHtml(dirtyHtml);
    expect(cleanHtml).not.toContain("<script");
    expect(cleanHtml).not.toContain("<iframe");
    expect(cleanHtml).not.toContain("onclick");
    expect(cleanHtml).not.toContain("javascript:");
    expect(cleanHtml).toContain("<p>Mount Bromo</p>");

    // 6. Codebase-wide NEXT_PUBLIC_* & dangerouslySetInnerHTML audit
    const allowedPublicEnvVars = new Set([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    ]);

    for (const file of collectSourceFiles(SRC_DIR)) {
      const content = readFileSync(file, "utf8");
      for (const m of content.matchAll(/\bNEXT_PUBLIC_[A-Z0-9_]+\b/g)) {
        expect(
          allowedPublicEnvVars.has(m[0]),
          `Unexpected public env var ${m[0]} in ${file}`,
        ).toBe(true);
      }
      if (content.includes("dangerouslySetInnerHTML")) {
        // Allowed only for centralized `:root` theme CSS variable injection (`src/app/layout.tsx`) and pre-sanitized CMS HTML pages.
        expect(file).toMatch(/packages|destinations|blog|app[\\/]layout\.tsx$/);
      }
    }
  });

  it("Criterion 3: executes end-to-end DOKU signed production-mode transaction + PDF receipt verification and logical PostgreSQL snapshot/restore recovery drill with 0 capacity drift", async () => {
    process.env.DOKU_CLIENT_ID = "BRN-PROD-CERT-01";
    process.env.DOKU_SECRET_KEY = "SK-prod-certification-drill-secret-2026";
    resetServerEnvCache();

    let sentMagicUrl = "";
    setEmailTransportForTests(async (msg) => {
      const m = /(http[^\s"]+\/bookings\/access\/[A-Za-z0-9_-]+)/.exec(msg.text);
      if (m?.[1]) sentMagicUrl = m[1];
      return { providerMessageId: `re_cert_${randomUUID()}` };
    });

    const schedule = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      capacity: 8,
      publicPriceAdult: 8_500_000,
      publicPriceChild: 6_400_000,
    });

    // 1. End-to-end checkout -> signed DOKU webhook -> confirmation email -> completed + Receipt PDF
    const checkout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Certification Buyer",
          email: "cert-buyer@indonesiaepic.test",
          phone: "+6281210102020",
        },
        participants: [
          { fullName: "Certification Buyer", participantType: "adult" },
          { fullName: "Certification Companion", participantType: "adult" },
        ],
      },
      {
        actor: null,
        clientIp: "198.51.100.250",
        publicOrigin: "http://localhost:3000",
      },
    );

    const rawBody = JSON.stringify({
      event_id: `evt-cert-${randomUUID()}`,
      order: { invoice_number: checkout.invoiceNumber, amount: checkout.totalAmount },
      transaction: { status: "SUCCESS", original_request_id: "DOKU-CERT-TX-001" },
    });
    const requestId = `req-cert-${randomUUID()}`;
    const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const digest = computeDokuBodyDigest(rawBody);
    const signature = signDokuPayload({
      clientId: "BRN-PROD-CERT-01",
      secretKey: "SK-prod-certification-drill-secret-2026",
      requestId,
      requestTimestamp,
      requestTarget: "/api/webhooks/doku",
      rawBody,
    });

    const webhookOutcome = await processDokuWebhook(db, {
      rawBody,
      clientIdHeader: "BRN-PROD-CERT-01",
      requestIdHeader: requestId,
      requestTimestampHeader: requestTimestamp,
      signatureHeader: signature,
      digestHeader: `SHA-256=${digest}`,
    });
    expect(webhookOutcome.ok).toBe(true);
    expect(sentMagicUrl).toContain("/bookings/access/");

    const rawToken = sentMagicUrl.split("/bookings/access/")[1]!;
    const receiptPdf = await generateB2cBookingDocumentPdf(db, {
      actor: null,
      magicToken: rawToken,
      rawBookingId: checkout.bookingId,
      rawDocType: "receipt",
    });
    expect(receiptPdf.documentNumber).toMatch(/^RCP-\d{6}-[0-9A-Z]{6}$/);

    // 2. Logical PostgreSQL backup & clean-instance restore drill
    const [snapSchedule] = await db
      .select()
      .from(schema.tourSchedules)
      .where(eq(schema.tourSchedules.id, schedule.id));
    const [snapBooking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, checkout.bookingId));
    const snapParticipants = await db
      .select()
      .from(schema.bookingParticipants)
      .where(eq(schema.bookingParticipants.bookingId, checkout.bookingId));
    const snapPayments = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.bookingId, checkout.bookingId));

    const recoveryDb = await createTestDb();
    try {
      await recoveryDb.db.insert(schema.tourSchedules).values(snapSchedule!);
      await recoveryDb.db.insert(schema.bookings).values(snapBooking!);
      await recoveryDb.db.insert(schema.bookingParticipants).values(snapParticipants);
      await recoveryDb.db.insert(schema.payments).values(snapPayments);

      // Verify restored relational integrity, immutable snapshots, and 0 capacity drift on recovered DB
      const [restoredBooking] = await recoveryDb.db
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.id, checkout.bookingId));
      expect(restoredBooking?.status).toBe("completed");
      expect(restoredBooking?.totalAmount).toBe(17_000_000);

      const recoveryDrift = await reconcileScheduleCapacityDrift(recoveryDb.db, null);
      expect(recoveryDrift.healthy).toBe(true);
      expect(recoveryDrift.driftCount).toBe(0);
    } finally {
      await recoveryDb.close();
      delete process.env.DOKU_CLIENT_ID;
      delete process.env.DOKU_SECRET_KEY;
      resetServerEnvCache();
    }
  });
});
