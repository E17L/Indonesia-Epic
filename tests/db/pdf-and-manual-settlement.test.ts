import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import {
  setEmailTransportForTests,
  type OutboundEmailMessage,
} from "@/server/email/resend-client";
import { toErrorResponse, toPdfResponse } from "@/server/http/api-response";
import { computeDokuBodyDigest, signDokuPayload } from "@/server/payments/doku-signature";
import { setDokuGatewayForTests } from "@/server/payments/doku-client";
import { extractTextFromPdfBuffer } from "@/server/pdf/financial-documents";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import { reviewAdminPartnerAgency } from "@/server/services/admin-partner-service";
import {
  listAdminManualPayments,
  verifyAdminManualBankTransfer,
} from "@/server/services/admin-payment-service";
import { setAuthIdentityCreatorForTests } from "@/server/services/auth-service";
import { initiateB2cCheckout } from "@/server/services/checkout-service";
import {
  generateAdminBookingDocumentPdf,
  generateB2cBookingDocumentPdf,
  generatePartnerBookingDocumentPdf,
} from "@/server/services/document-pdf-service";
import { processDokuWebhook } from "@/server/services/doku-webhook-service";
import {
  createPartnerHubBooking,
  getPartnerAgencyBookingDetail,
  getPartnerFinancialSummary,
  registerPartnerAgency,
  setPartnerSubUserActiveStatus,
  submitPartnerBankTransferReference,
} from "@/server/services/partner-hub-service";
import {
  createTestDb,
  insertSchedule,
  tierByName,
  type TestDb,
} from "../support/db";

const DOKU_TEST_CLIENT_ID = "BRN-P7-TEST";
const DOKU_TEST_SECRET = "SK-phase7-test-secret-key-987654";

let t: TestDb;
let db: Db;
let opsAdmin: SessionUser;
let customerA: SessionUser;
let customerB: SessionUser;
let sentEmails: OutboundEmailMessage[] = [];
let msgSeq = 0;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;

  const [adminRow] = await db
    .insert(schema.users)
    .values({
      email: "ops-p7@indonesiaepic.test",
      fullName: "Ops Finance Admin P7",
      role: "ops_admin",
      isActive: true,
    })
    .returning();

  const [custARow] = await db
    .insert(schema.users)
    .values({
      email: "traveler-a-p7@example.test",
      fullName: "Traveler Alpha",
      role: "customer",
      isActive: true,
      emailVerifiedAt: new Date(),
    })
    .returning();

  const [custBRow] = await db
    .insert(schema.users)
    .values({
      email: "traveler-b-p7@example.test",
      fullName: "Traveler Beta",
      role: "customer",
      isActive: true,
      emailVerifiedAt: new Date(),
    })
    .returning();

  opsAdmin = {
    id: adminRow!.id,
    email: adminRow!.email,
    fullName: adminRow!.fullName,
    role: "ops_admin",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
  };

  customerA = {
    id: custARow!.id,
    email: custARow!.email,
    fullName: custARow!.fullName,
    role: "customer",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: custARow!.emailVerifiedAt,
  };

  customerB = {
    id: custBRow!.id,
    email: custBRow!.email,
    fullName: custBRow!.fullName,
    role: "customer",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: custBRow!.emailVerifiedAt,
  };
});

beforeEach(() => {
  sentEmails = [];
  process.env.DOKU_CLIENT_ID = DOKU_TEST_CLIENT_ID;
  process.env.DOKU_SECRET_KEY = DOKU_TEST_SECRET;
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
  setEmailTransportForTests(async (msg) => {
    sentEmails.push(msg);
    return { providerMessageId: `re_p7_${++msgSeq}` };
  });
});

afterEach(() => {
  setTurnstileVerifierForTests(null);
  setAuthIdentityCreatorForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  delete process.env.DOKU_CLIENT_ID;
  delete process.env.DOKU_SECRET_KEY;
  resetServerEnvCache();
  resetInMemoryRateLimits();
});

afterAll(async () => t?.close());

async function sessionForUserEmail(email: string): Promise<SessionUser> {
  const [row] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email.toLowerCase()));
  if (!row) throw new Error(`User ${email} not found`);
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    partnerAgencyId: row.partnerAgencyId,
    isActive: row.isActive,
    emailVerifiedAt: row.emailVerifiedAt,
  };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const res = (await promise) as { filename: string; pdfBuffer: Buffer };
    return toPdfResponse({ filename: res.filename, pdfBuffer: res.pdfBuffer }).status;
  } catch (err) {
    return toErrorResponse(err).status;
  }
}

function signDokuSuccessWebhook(invoiceNumber: string, amount: number, eventId: string) {
  const rawBody = JSON.stringify({
    event_id: eventId,
    order: { invoice_number: invoiceNumber, amount },
    transaction: { status: "SUCCESS", original_request_id: `DOKU-SETTLED-${eventId}` },
  });
  const requestId = `req-${eventId}`;
  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const digest = computeDokuBodyDigest(rawBody);
  const signature = signDokuPayload({
    clientId: DOKU_TEST_CLIENT_ID,
    secretKey: DOKU_TEST_SECRET,
    requestId,
    requestTimestamp,
    requestTarget: "/api/webhooks/doku",
    rawBody,
  });
  return {
    rawBody,
    clientIdHeader: DOKU_TEST_CLIENT_ID,
    requestIdHeader: requestId,
    requestTimestampHeader: requestTimestamp,
    signatureHeader: signature,
    digestHeader: `SHA-256=${digest}`,
  };
}

describe("Phase 7 — Manual Bank-Transfer Settlement, Serverless PDFs & Multi-Tenant Document AuthZ", () => {
  it("Criterion 1: enforces admin RBAC, supports partner wire reference submission, verifies bank transfers idempotently with audit_logs + partner-only confirmation email, and unlocks Receipt PDF", async () => {
    const silverTier = await tierByName(db, "Silver");
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 12,
      publicPriceAdult: 3_000_000,
      publicPriceChild: 2_000_000,
    });

    const reg = await registerPartnerAgency(
      db,
      {
        companyName: "Nusantara Voyages P7",
        legalBusinessName: "PT Nusantara Voyages Internasional",
        taxIdNpwp: "01.999.888.7-012.000",
        businessLicenseNumber: "NIB-P7-001",
        contactEmail: "finance-nv@partner-p7.test",
        contactPhone: "+628119990001",
        address: "Jl. Sudirman Kav. 52, Jakarta",
        adminFullName: "Rina Hartono",
        adminEmail: "rina@partner-p7.test",
        password: "StrongPassword123!",
      },
      { clientIp: "198.51.100.71" },
    );

    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "approved",
      tierId: silverTier.id,
      reason: "Approved Silver tier for Phase 7 test",
    });

    const agencyAdmin = await sessionForUserEmail("rina@partner-p7.test");
    sentEmails = [];

    const endTravelerEmail = "vip-end-client-p7@gmail.test";
    const booking = await createPartnerHubBooking(
      db,
      agencyAdmin,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 1,
        paymentMethod: "bank_transfer_manual",
        agencyBookingRef: "NV-2026-881",
        contact: {
          name: "Dr. End Traveler",
          email: endTravelerEmail,
          phone: "+628170001234",
        },
        participants: [
          { fullName: "Dr. End Traveler", participantType: "adult", identityNumber: "P778899" },
          { fullName: "Mrs. End Traveler", participantType: "adult" },
          { fullName: "Jr. End Traveler", participantType: "child" },
        ],
      },
      { partnerOrigin: "http://partner.localhost:3000" },
    );

    // Silver 15%: Adult 3,000,000 * 0.85 = 2,550,000; Child 2,000,000 * 0.85 = 1,700,000 -> 2*2.55M + 1.7M = 6,800,000
    expect(booking.totalNetAmount).toBe(6_800_000);

    // Receipt is NOT available before payment verification (409 RECEIPT_NOT_AVAILABLE)
    const preReceiptErr = await generatePartnerBookingDocumentPdf(
      db,
      agencyAdmin,
      booking.bookingId,
      "receipt",
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(isDomainError(preReceiptErr, "RECEIPT_NOT_AVAILABLE")).toBe(true);

    // Partner submits wire transfer reference
    const submitted = await submitPartnerBankTransferReference(
      db,
      agencyAdmin,
      booking.bookingId,
      {
        bankReference: "MANDIRI-WIRE-882910",
        payerBankName: "BCA Corporate",
        transferNote: "Settled morning batch",
      },
    );
    expect(submitted.submittedBankReference).toBe("BCA Corporate: MANDIRI-WIRE-882910");

    // Financial summary shows open bank transfer before admin verification
    const preFinance = await getPartnerFinancialSummary(db, agencyAdmin);
    expect(preFinance.kpis.openBankTransferCount).toBe(1);
    expect(preFinance.kpis.openBankTransferAmount).toBe(6_800_000);
    expect(preFinance.kpis.settledCount).toBe(0);
    expect(preFinance.openBankTransfers[0]?.submittedBankReference).toBe(
      "BCA Corporate: MANDIRI-WIRE-882910",
    );

    // Non-admin actors cannot verify manual bank transfers (401 / 403)
    expect(
      await verifyAdminManualBankTransfer(db, null, submitted.paymentId, {}).then(
        () => 200,
        (e) => toErrorResponse(e).status,
      ),
    ).toBe(401);
    expect(
      await verifyAdminManualBankTransfer(db, customerA, submitted.paymentId, {}).then(
        () => 200,
        (e) => toErrorResponse(e).status,
      ),
    ).toBe(403);
    expect(
      await verifyAdminManualBankTransfer(db, agencyAdmin, submitted.paymentId, {}).then(
        () => 200,
        (e) => toErrorResponse(e).status,
      ),
    ).toBe(403);

    // Admin payment queue lists the pending transfer with submitted wire reference
    const adminQueue = await listAdminManualPayments(db, opsAdmin);
    const pendingEntry = adminQueue.payments.find((p) => p.paymentId === submitted.paymentId);
    expect(pendingEntry?.submittedBankReference).toBe("BCA Corporate: MANDIRI-WIRE-882910");

    sentEmails = [];

    // Admin verifies manual bank transfer -> transitions payment to paid & booking confirmed -> completed
    const verified1 = await verifyAdminManualBankTransfer(db, opsAdmin, submitted.paymentId, {
      note: "Matched Mandiri corporate statement #882910",
    });
    expect(verified1.alreadyVerified).toBe(false);
    expect(verified1.paymentStatus).toBe("paid");
    expect(verified1.bookingStatus).toBe("completed");
    expect(verified1.settlementReference).toBe("BCA Corporate: MANDIRI-WIRE-882910");
    expect(verified1.receiptDocumentNumber).toMatch(/^RCP-\d{6}-[0-9A-Z]{6}$/);

    // Verify audit_logs entry written once
    const verifyAuditsAfterFirst = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.entityType, "payment"),
          eq(schema.auditLogs.entityId, submitted.paymentId),
          eq(schema.auditLogs.action, "payment.manual_bank_transfer_verified"),
        ),
      );
    expect(verifyAuditsAfterFirst).toHaveLength(1);
    expect(verifyAuditsAfterFirst[0]?.actorUserId).toBe(opsAdmin.id);

    // Confirmation emails routed strictly to partner (rina@ + finance-nv@), NEVER end-traveler!
    expect(sentEmails.length).toBe(2);
    const recipients = sentEmails.map((m) => m.to.toLowerCase());
    expect(recipients).toContain("rina@partner-p7.test");
    expect(recipients).toContain("finance-nv@partner-p7.test");
    expect(recipients).not.toContain(endTravelerEmail);

    const confirmationEmailCount = sentEmails.length;

    // Idempotent second call: returns alreadyVerified=true, writes 0 extra audits & sends 0 extra emails
    const verified2 = await verifyAdminManualBankTransfer(db, opsAdmin, submitted.paymentId, {
      note: "Accidental double click",
    });
    expect(verified2.alreadyVerified).toBe(true);
    expect(verified2.bookingStatus).toBe("completed");
    expect(verified2.receiptDocumentNumber).toBe(verified1.receiptDocumentNumber);

    const verifyAuditsAfterSecond = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.entityType, "payment"),
          eq(schema.auditLogs.entityId, submitted.paymentId),
          eq(schema.auditLogs.action, "payment.manual_bank_transfer_verified"),
        ),
      );
    expect(verifyAuditsAfterSecond).toHaveLength(1);
    expect(sentEmails.length).toBe(confirmationEmailCount);

    // Partner financial summary & booking detail now reflect settled transaction + downloadable Receipt PDF
    const postFinance = await getPartnerFinancialSummary(db, agencyAdmin);
    expect(postFinance.kpis.openBankTransferCount).toBe(0);
    expect(postFinance.kpis.settledCount).toBe(1);
    expect(postFinance.kpis.settledNetAmount).toBe(6_800_000);
    expect(postFinance.kpis.settledEstimatedMargin).toBe(1_200_000);
    expect(postFinance.settledTransactions[0]?.receiptDocumentNumber).toBe(
      verified1.receiptDocumentNumber,
    );

    const detail = await getPartnerAgencyBookingDetail(db, agencyAdmin, booking.bookingId);
    expect(detail.receiptDocumentNumber).toBe(verified1.receiptDocumentNumber);

    const receiptPdf = await generatePartnerBookingDocumentPdf(
      db,
      agencyAdmin,
      booking.bookingId,
      "receipt",
    );
    expect(receiptPdf.pdfBuffer.subarray(0, 7).toString("latin1")).toContain("%PDF-1.");
    const extractedReceiptText = extractTextFromPdfBuffer(receiptPdf.pdfBuffer);
    expect(extractedReceiptText).toContain("B2B PAYMENT RECEIPT");
    expect(extractedReceiptText).toContain(verified1.receiptDocumentNumber);
    expect(extractedReceiptText).toContain("PT Nusantara Voyages Internasional");
    expect(extractedReceiptText).toContain("BCA Corporate:");
    expect(extractedReceiptText).toContain("MANDIRI-WIRE-");
    expect(extractedReceiptText).toContain("882910");
  });

  it("Criterion 2: renders B2C & B2B Invoice/Receipt PDFs on serverless Node without Chromium and structurally + byte-level isolates B2C documents from B2B pricing fields (ADR-08, B-10)", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      capacity: 10,
      publicPriceAdult: 8_500_000,
      publicPriceChild: 6_400_000,
    });

    // Guest B2C checkout + signed DOKU webhook settlement
    const guestCheckout = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Elena Guest",
          email: "elena-guest-p7@example.test",
          phone: "+6281234567890",
        },
        participants: [
          { fullName: "Elena Guest", participantType: "adult" },
          { fullName: "Marco Guest", participantType: "adult" },
        ],
      },
      {
        actor: null,
        clientIp: "198.51.100.72",
        publicOrigin: "http://localhost:3000",
      },
    );

    sentEmails = [];
    const signed = signDokuSuccessWebhook(
      guestCheckout.invoiceNumber,
      guestCheckout.totalAmount,
      `evt-p7-${randomUUID()}`,
    );
    const webhookRes = await processDokuWebhook(db, signed);
    expect(webhookRes.ok).toBe(true);

    // Extract raw magic token from confirmation email sent to guest
    const magicMail = sentEmails.find((m) => m.to === "elena-guest-p7@example.test");
    expect(magicMail).toBeDefined();
    const tokenMatch = /\/bookings\/access\/([A-Za-z0-9_-]+)/.exec(magicMail!.text);
    expect(tokenMatch?.[1]).toBeDefined();
    const rawMagicToken = decodeURIComponent(tokenMatch![1]!);

    const b2cInvoice = await generateB2cBookingDocumentPdf(db, {
      actor: null,
      magicToken: rawMagicToken,
      rawBookingId: guestCheckout.bookingId,
      rawDocType: "invoice",
    });
    const b2cReceipt = await generateB2cBookingDocumentPdf(db, {
      actor: null,
      magicToken: rawMagicToken,
      rawBookingId: guestCheckout.bookingId,
      rawDocType: "receipt",
    });

    expect(b2cInvoice.documentNumber).toMatch(/^INV-\d{6}-[0-9A-Z]{6}$/);
    expect(b2cReceipt.documentNumber).toMatch(/^RCP-\d{6}-[0-9A-Z]{6}$/);
    expect(b2cInvoice.pdfBuffer.subarray(0, 7).toString("latin1")).toContain("%PDF-1.");
    expect(b2cInvoice.pdfBuffer.toString("latin1")).toContain("%%EOF");
    expect(b2cReceipt.pdfBuffer.subarray(0, 7).toString("latin1")).toContain("%PDF-1.");

    // Structural DTO assertion (ADR-08): zero B2B keys exist on B2C DTOs
    const forbiddenB2bDtoKeys = [
      "agencyName",
      "agencyCode",
      "agencyLegalName",
      "agencyTaxIdNpwp",
      "pricingTierSnapshot",
      "appliedDiscountPercent",
      "totalNetAmount",
      "totalNetPaid",
      "estimatedPartnerMargin",
      "unitNetPrice",
    ];
    for (const key of forbiddenB2bDtoKeys) {
      expect(b2cInvoice.dto).not.toHaveProperty(key);
      expect(b2cReceipt.dto).not.toHaveProperty(key);
    }

    // Rendered PDF text assertions + leak scan
    const invText = extractTextFromPdfBuffer(b2cInvoice.pdfBuffer);
    const rcpText = extractTextFromPdfBuffer(b2cReceipt.pdfBuffer);

    expect(invText).toContain("COMMERCIAL INVOICE");
    expect(invText).toContain(b2cInvoice.documentNumber);
    expect(invText).toContain(guestCheckout.bookingReference);
    expect(invText).toContain("Elena Guest");
    expect(invText).toContain("PAID");

    expect(rcpText).toContain("PAYMENT RECEIPT");
    expect(rcpText).toContain(b2cReceipt.documentNumber);
    expect(rcpText).toContain(guestCheckout.bookingReference);
    expect(rcpText).toContain("PAID IN FULL");

    for (const forbiddenTerm of [
      "B2B PARTNER",
      "Partner Net",
      "Estimated Partner Margin",
      "CONFIDENTIAL B2B",
      "Contract Tier",
      "Bronze",
      "Silver",
      "Gold",
    ]) {
      expect(invText).not.toContain(forbiddenTerm);
      expect(rcpText).not.toContain(forbiddenTerm);
    }
  });

  it("Criterion 3: returns 401/403 on all unauthenticated, cross-agency, deactivated-staff, and cross-channel PDF download attempts while preserving read-only PDF access for suspended agencies (BR-4)", async () => {
    const goldTier = await tierByName(db, "Gold");
    const bronzeTier = await tierByName(db, "Bronze");
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 15,
      publicPriceAdult: 3_000_000,
      publicPriceChild: 2_000_000,
    });

    // Register & approve Agency Alpha and Agency Beta
    const regAlpha = await registerPartnerAgency(
      db,
      {
        companyName: "Alpha Escapes P7",
        contactEmail: "alpha@p7-agency.test",
        contactPhone: "+628110007701",
        adminFullName: "Alpha Boss",
        adminEmail: "boss-alpha@p7-agency.test",
        password: "StrongPassword123!",
      },
      { clientIp: "198.51.100.73" },
    );
    const regBeta = await registerPartnerAgency(
      db,
      {
        companyName: "Beta Holidays P7",
        contactEmail: "beta@p7-agency.test",
        contactPhone: "+628110007702",
        adminFullName: "Beta Boss",
        adminEmail: "boss-beta@p7-agency.test",
        password: "StrongPassword123!",
      },
      { clientIp: "198.51.100.74" },
    );

    await reviewAdminPartnerAgency(db, opsAdmin, regAlpha.agencyId, {
      status: "approved",
      tierId: goldTier.id,
      reason: "Approve Alpha",
    });
    await reviewAdminPartnerAgency(db, opsAdmin, regBeta.agencyId, {
      status: "approved",
      tierId: bronzeTier.id,
      reason: "Approve Beta",
    });

    // Also add an agent sub-user under Alpha so we can test instant deactivation
    const [alphaSubRow] = await db
      .insert(schema.users)
      .values({
        email: "agent-alpha@p7-agency.test",
        fullName: "Alpha Sub Agent",
        role: "agency_agent",
        partnerAgencyId: regAlpha.agencyId,
        isActive: true,
        emailVerifiedAt: new Date(),
      })
      .returning();

    const alphaAdmin = await sessionForUserEmail("boss-alpha@p7-agency.test");
    const alphaAgent = await sessionForUserEmail(alphaSubRow!.email);
    const betaAdmin = await sessionForUserEmail("boss-beta@p7-agency.test");

    const alphaBooking = await createPartnerHubBooking(
      db,
      alphaAdmin,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        paymentMethod: "bank_transfer_manual",
        contact: {
          name: "Alpha Client",
          email: "alpha-client@traveler.test",
          phone: "+628130001111",
        },
        participants: [{ fullName: "Alpha Client", participantType: "adult" }],
      },
      { partnerOrigin: "http://partner.localhost:3000" },
    );

    // Registered Customer A creates a B2C booking
    const custABooking = await initiateB2cCheckout(
      db,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        locale: "en",
        contact: {
          name: "Traveler Alpha",
          email: customerA.email,
          phone: "+628130002222",
        },
        participants: [{ fullName: "Traveler Alpha", participantType: "adult" }],
      },
      {
        actor: customerA,
        clientIp: "198.51.100.75",
        publicOrigin: "http://localhost:3000",
      },
    );

    // 1. Unauthenticated requests -> 401
    expect(
      await statusOf(generatePartnerBookingDocumentPdf(db, null, alphaBooking.bookingId, "invoice")),
    ).toBe(401);
    expect(
      await statusOf(
        generateB2cBookingDocumentPdf(db, {
          actor: null,
          magicToken: null,
          rawBookingId: custABooking.bookingId,
          rawDocType: "invoice",
        }),
      ),
    ).toBe(401);
    expect(
      await statusOf(generateAdminBookingDocumentPdf(db, null, alphaBooking.bookingId, "invoice")),
    ).toBe(401);

    // 2. Cross-agency Partner Beta trying to download Partner Alpha's invoice -> 403
    expect(
      await statusOf(
        generatePartnerBookingDocumentPdf(db, betaAdmin, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(403);

    // 3. Partner Alpha trying to download B2C Customer A's invoice via partner route -> 403
    expect(
      await statusOf(
        generatePartnerBookingDocumentPdf(db, alphaAdmin, custABooking.bookingId, "invoice"),
      ),
    ).toBe(403);

    // 4. Customer A (or forged magic token) trying to download Partner Alpha's B2B invoice via B2C route -> 403
    expect(
      await statusOf(
        generateB2cBookingDocumentPdf(db, {
          actor: customerA,
          rawBookingId: alphaBooking.bookingId,
          rawDocType: "invoice",
        }),
      ),
    ).toBe(403);
    expect(
      await statusOf(
        generateB2cBookingDocumentPdf(db, {
          actor: null,
          magicToken: "forged_magic_token_that_is_at_least_32_characters_long",
          rawBookingId: custABooking.bookingId,
          rawDocType: "invoice",
        }),
      ),
    ).toBe(403);

    // 5. Cross-customer: Customer B trying to download Customer A's B2C invoice -> 403
    expect(
      await statusOf(
        generateB2cBookingDocumentPdf(db, {
          actor: customerB,
          rawBookingId: custABooking.bookingId,
          rawDocType: "invoice",
        }),
      ),
    ).toBe(403);

    // 6. Active Alpha sub-agent can download Alpha's invoice (200), then immediately gets 403 once deactivated
    expect(
      await statusOf(
        generatePartnerBookingDocumentPdf(db, alphaAgent, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(200);

    await setPartnerSubUserActiveStatus(db, alphaAdmin, alphaAgent.id, {
      isActive: false,
      reason: "Left company",
    });

    expect(
      await statusOf(
        generatePartnerBookingDocumentPdf(db, alphaAgent, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(403);

    // 7. Suspending Agency Alpha blocks wire reference mutation (403) while retaining read-only PDF download (200, BR-4)
    await reviewAdminPartnerAgency(db, opsAdmin, regAlpha.agencyId, {
      status: "suspended",
      reason: "Compliance audit hold",
    });

    expect(
      await submitPartnerBankTransferReference(db, alphaAdmin, alphaBooking.bookingId, {
        bankReference: "BLOCKED-WHILE-SUSPENDED",
      }).then(
        () => 200,
        (e) => toErrorResponse(e).status,
      ),
    ).toBe(403);

    expect(
      await statusOf(
        generatePartnerBookingDocumentPdf(db, alphaAdmin, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(200);

    // 8. Ops Admin can download both B2B and B2C invoices (200), while non-admin gets 403
    expect(
      await statusOf(
        generateAdminBookingDocumentPdf(db, alphaAdmin, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(403);
    expect(
      await statusOf(
        generateAdminBookingDocumentPdf(db, opsAdmin, alphaBooking.bookingId, "invoice"),
      ),
    ).toBe(200);
    expect(
      await statusOf(
        generateAdminBookingDocumentPdf(db, opsAdmin, custABooking.bookingId, "invoice"),
      ),
    ).toBe(200);
  });
});
