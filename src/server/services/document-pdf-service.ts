import "server-only";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  bookingAccessTokens,
  bookings,
  partnerAgencies,
  payments,
  tourSchedules,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import {
  formatCommercialInvoiceNumber,
  formatPaymentReceiptNumber,
  type B2bCommercialInvoicePdfDto,
  type B2bDocumentLineItemDto,
  type B2bPaymentReceiptPdfDto,
  type B2cCommercialInvoicePdfDto,
  type B2cDocumentLineItemDto,
  type B2cPaymentReceiptPdfDto,
  type BankSettlementInstructionsDto,
} from "@/server/pdf/document-dtos";
import {
  renderB2bInvoicePdf,
  renderB2bReceiptPdf,
  renderB2cInvoicePdf,
  renderB2cReceiptPdf,
} from "@/server/pdf/financial-documents";
import {
  hashMagicLinkToken,
  isPlausibleMagicLinkToken,
} from "@/server/security/magic-link";
import { getCurrentSessionUser } from "@/server/services/auth-service";
import { resolveVerifiedPartnerTenant } from "@/server/services/partner-hub-service";

export const financialDocumentTypeSchema = z.enum(["invoice", "receipt"]);
export type FinancialDocumentType = z.infer<typeof financialDocumentTypeSchema>;

const uuidSchema = z.uuid();

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export function getSettlementBankInstructions(): BankSettlementInstructionsDto {
  const env = serverEnv();
  return {
    bankName: env.SETTLEMENT_BANK_NAME,
    accountNumber: env.SETTLEMENT_BANK_ACCOUNT_NUMBER,
    accountHolder: env.SETTLEMENT_BANK_ACCOUNT_HOLDER,
  };
}

export interface GeneratedPdfResult<TDto> {
  filename: string;
  documentNumber: string;
  pdfBuffer: Buffer;
  dto: TDto;
}

function buildB2cLineItems(booking: typeof bookings.$inferSelect): B2cDocumentLineItemDto[] {
  const items: B2cDocumentLineItemDto[] = [
    {
      description: `${booking.packageTitleSnapshot} — Adult Traveler`,
      quantity: booking.adultCount,
      unitPrice: booking.unitAppliedPriceAdult,
      subtotal: booking.adultCount * booking.unitAppliedPriceAdult,
    },
  ];
  if (booking.childCount > 0) {
    items.push({
      description: `${booking.packageTitleSnapshot} — Child Traveler`,
      quantity: booking.childCount,
      unitPrice: booking.unitAppliedPriceChild,
      subtotal: booking.childCount * booking.unitAppliedPriceChild,
    });
  }
  return items;
}

function buildB2bLineItems(booking: typeof bookings.$inferSelect): B2bDocumentLineItemDto[] {
  const items: B2bDocumentLineItemDto[] = [
    {
      description: `${booking.packageTitleSnapshot} — Adult Seat`,
      quantity: booking.adultCount,
      unitRetailPrice: booking.unitPublicPriceAdult,
      unitNetPrice: booking.unitAppliedPriceAdult,
      netSubtotal: booking.adultCount * booking.unitAppliedPriceAdult,
    },
  ];
  if (booking.childCount > 0) {
    items.push({
      description: `${booking.packageTitleSnapshot} — Child Seat`,
      quantity: booking.childCount,
      unitRetailPrice: booking.unitPublicPriceChild,
      unitNetPrice: booking.unitAppliedPriceChild,
      netSubtotal: booking.childCount * booking.unitAppliedPriceChild,
    });
  }
  return items;
}

async function loadLatestAndPaidPayment(db: Db, bookingId: string) {
  const rows = await db
    .select()
    .from(payments)
    .where(eq(payments.bookingId, bookingId))
    .orderBy(desc(payments.createdAt));
  const paid = rows.find((p) => p.status === "paid") ?? null;
  const latest = paid ?? rows[0] ?? null;
  return { latest, paid };
}

async function renderB2cDocument(
  db: Db,
  booking: typeof bookings.$inferSelect,
  schedule: { departureDate: string; returnDate: string },
  docType: FinancialDocumentType,
): Promise<GeneratedPdfResult<B2cCommercialInvoicePdfDto | B2cPaymentReceiptPdfDto>> {
  const { latest, paid } = await loadLatestAndPaidPayment(db, booking.id);
  const invoiceNumber = formatCommercialInvoiceNumber(
    booking.bookingReference,
    booking.id,
    booking.createdAt,
  );
  const lineItems = buildB2cLineItems(booking);

  if (docType === "invoice") {
    const dto: B2cCommercialInvoicePdfDto = {
      channel: "b2c",
      documentType: "invoice",
      documentNumber: invoiceNumber,
      issuedAt: booking.createdAt.toISOString(),
      bookingReference: booking.bookingReference,
      bookingStatus: booking.status,
      packageTitle: booking.packageTitleSnapshot,
      departureDate: schedule.departureDate,
      returnDate: schedule.returnDate,
      billedToName: booking.contactName,
      billedToEmail: booking.contactEmail,
      billedToPhone: booking.contactPhone,
      currency: booking.currency,
      lineItems,
      totalAmount: booking.totalAmount,
      paymentStatus: paid ? "paid" : "unpaid",
      paymentMethodLabel: "DOKU Online Payment",
      paymentReference: paid?.providerReference ?? latest?.invoiceNumber ?? null,
    };
    const pdfBuffer = await renderB2cInvoicePdf(dto);
    return {
      filename: `${dto.documentNumber}.pdf`,
      documentNumber: dto.documentNumber,
      pdfBuffer,
      dto,
    };
  }

  if (!paid) {
    throw new DomainError(
      "RECEIPT_NOT_AVAILABLE",
      "Payment receipt is only available after payment verification",
    );
  }

  const paidDate = paid.paidAt ?? paid.updatedAt;
  const receiptNumber = formatPaymentReceiptNumber(booking.bookingReference, paid.id, paidDate);
  const dto: B2cPaymentReceiptPdfDto = {
    channel: "b2c",
    documentType: "receipt",
    documentNumber: receiptNumber,
    invoiceNumber,
    issuedAt: paidDate.toISOString(),
    paidAt: paidDate.toISOString(),
    bookingReference: booking.bookingReference,
    bookingStatus: booking.status,
    packageTitle: booking.packageTitleSnapshot,
    departureDate: schedule.departureDate,
    returnDate: schedule.returnDate,
    receivedFromName: booking.contactName,
    receivedFromEmail: booking.contactEmail,
    receivedFromPhone: booking.contactPhone,
    currency: booking.currency,
    lineItems,
    amountPaid: paid.amount,
    paymentMethodLabel: "DOKU Online Payment",
    paymentReference: paid.providerReference ?? paid.invoiceNumber,
  };
  const pdfBuffer = await renderB2cReceiptPdf(dto);
  return {
    filename: `${dto.documentNumber}.pdf`,
    documentNumber: dto.documentNumber,
    pdfBuffer,
    dto,
  };
}

async function renderB2bDocument(
  db: Db,
  booking: typeof bookings.$inferSelect,
  schedule: { departureDate: string; returnDate: string },
  agency: typeof partnerAgencies.$inferSelect,
  docType: FinancialDocumentType,
): Promise<GeneratedPdfResult<B2bCommercialInvoicePdfDto | B2bPaymentReceiptPdfDto>> {
  const { latest, paid } = await loadLatestAndPaidPayment(db, booking.id);
  const invoiceNumber = formatCommercialInvoiceNumber(
    booking.bookingReference,
    booking.id,
    booking.createdAt,
  );
  const lineItems = buildB2bLineItems(booking);
  const paymentMethod: "doku" | "bank_transfer_manual" =
    latest?.paymentMethod === "bank_transfer_manual" ? "bank_transfer_manual" : "doku";

  if (docType === "invoice") {
    const dto: B2bCommercialInvoicePdfDto = {
      channel: "b2b",
      documentType: "invoice",
      documentNumber: invoiceNumber,
      issuedAt: booking.createdAt.toISOString(),
      bookingReference: booking.bookingReference,
      agencyBookingRef: booking.agencyBookingRef,
      bookingStatus: booking.status,
      agencyName: agency.companyName,
      agencyLegalName: agency.legalBusinessName,
      agencyCode: agency.agencyCode,
      agencyTaxIdNpwp: agency.taxIdNpwp,
      agencyContactEmail: agency.contactEmail,
      agencyContactPhone: agency.contactPhone,
      agencyAddress: agency.address,
      pricingTierSnapshot: booking.pricingTierSnapshot,
      appliedDiscountPercent: booking.appliedDiscountPercent,
      packageTitle: booking.packageTitleSnapshot,
      departureDate: schedule.departureDate,
      returnDate: schedule.returnDate,
      endTravelerLeadName: booking.contactName,
      currency: booking.currency,
      lineItems,
      totalRetailAmount: booking.totalPublicAmount,
      totalNetAmount: booking.totalAmount,
      estimatedPartnerMargin: Math.max(0, booking.totalPublicAmount - booking.totalAmount),
      paymentMethod,
      paymentInvoiceNumber: latest?.invoiceNumber ?? `BT-${booking.bookingReference}`,
      bankTransferReference: latest?.providerReference ?? null,
      paymentStatus: paid ? "paid" : "unpaid",
      holdExpiresAt: booking.expiresAt ? booking.expiresAt.toISOString() : null,
      bankInstructions:
        paymentMethod === "bank_transfer_manual" ? getSettlementBankInstructions() : null,
    };
    const pdfBuffer = await renderB2bInvoicePdf(dto);
    return {
      filename: `${dto.documentNumber}.pdf`,
      documentNumber: dto.documentNumber,
      pdfBuffer,
      dto,
    };
  }

  if (!paid) {
    throw new DomainError(
      "RECEIPT_NOT_AVAILABLE",
      "Payment receipt is only available after payment settlement",
    );
  }

  const paidDate = paid.paidAt ?? paid.updatedAt;
  const receiptNumber = formatPaymentReceiptNumber(booking.bookingReference, paid.id, paidDate);
  const paidMethod: "doku" | "bank_transfer_manual" =
    paid.paymentMethod === "bank_transfer_manual" ? "bank_transfer_manual" : "doku";

  const dto: B2bPaymentReceiptPdfDto = {
    channel: "b2b",
    documentType: "receipt",
    documentNumber: receiptNumber,
    invoiceNumber,
    issuedAt: paidDate.toISOString(),
    paidAt: paidDate.toISOString(),
    bookingReference: booking.bookingReference,
    agencyBookingRef: booking.agencyBookingRef,
    bookingStatus: booking.status,
    agencyName: agency.companyName,
    agencyLegalName: agency.legalBusinessName,
    agencyCode: agency.agencyCode,
    agencyTaxIdNpwp: agency.taxIdNpwp,
    agencyContactEmail: agency.contactEmail,
    pricingTierSnapshot: booking.pricingTierSnapshot,
    packageTitle: booking.packageTitleSnapshot,
    departureDate: schedule.departureDate,
    returnDate: schedule.returnDate,
    endTravelerLeadName: booking.contactName,
    currency: booking.currency,
    lineItems,
    totalNetPaid: paid.amount,
    paymentMethod: paidMethod,
    paymentInvoiceNumber: paid.invoiceNumber,
    settlementReference: paid.providerReference ?? paid.invoiceNumber,
  };
  const pdfBuffer = await renderB2bReceiptPdf(dto);
  return {
    filename: `${dto.documentNumber}.pdf`,
    documentNumber: dto.documentNumber,
    pdfBuffer,
    dto,
  };
}

/**
 * Generates a B2B Partner Commercial Invoice or Payment Receipt PDF (`FR-13`, `ADR-08`, `B-10`).
 * - Unauthenticated requests throw `UNAUTHORIZED` (`401`).
 * - Deactivated staff, non-partner roles, or cross-agency booking IDs throw `FORBIDDEN` (`403`).
 */
export async function generatePartnerBookingDocumentPdf(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
  rawDocType: string,
): Promise<GeneratedPdfResult<B2bCommercialInvoicePdfDto | B2bPaymentReceiptPdfDto>> {
  if (!actor) {
    throw new DomainError("UNAUTHORIZED", "Partner authentication required");
  }
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
  });
  const bookingId = uuidSchema.parse(rawBookingId);
  const docType = financialDocumentTypeSchema.parse(rawDocType);

  const rows = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(eq(bookings.id, bookingId));

  const match = rows[0];
  if (!match) {
    throw new DomainError("BOOKING_NOT_FOUND", "Partner booking not found");
  }

  if (
    match.booking.bookingChannel !== "b2b_partner" ||
    match.booking.partnerAgencyId !== ctx.agency.id
  ) {
    throw new DomainError(
      "FORBIDDEN",
      "Cross-agency or cross-channel document access is forbidden",
    );
  }

  return renderB2bDocument(
    db,
    match.booking,
    { departureDate: match.departureDate, returnDate: match.returnDate },
    ctx.agency,
    docType,
  );
}

/**
 * Generates a B2C Customer/Guest Commercial Invoice or Payment Receipt PDF (`ADR-08`, `B-10`).
 * - Never renders B2B bookings (always throws `401` / `403`).
 * - Requires either the owning `customer` session or a valid unexpired SHA-256 magic-link token.
 */
export async function generateB2cBookingDocumentPdf(
  db: Db,
  input: {
    actor: SessionUser | null | undefined;
    magicToken?: string | null;
    rawBookingId: string;
    rawDocType: string;
  },
): Promise<GeneratedPdfResult<B2cCommercialInvoicePdfDto | B2cPaymentReceiptPdfDto>> {
  const hasActor = Boolean(input.actor);
  const hasToken = Boolean(input.magicToken && input.magicToken.trim().length > 0);
  if (!hasActor && !hasToken) {
    throw new DomainError("UNAUTHORIZED", "Authentication or valid booking access link required");
  }

  const bookingId = uuidSchema.parse(input.rawBookingId);
  const docType = financialDocumentTypeSchema.parse(input.rawDocType);

  const rows = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(eq(bookings.id, bookingId));

  const match = rows[0];
  if (!match) {
    throw new DomainError("FORBIDDEN", "Not authorized to access this booking document");
  }

  if (match.booking.bookingChannel === "b2b_partner") {
    throw new DomainError("FORBIDDEN", "B2B documents are not accessible on public routes");
  }

  const isOwnerCustomerSession = Boolean(
    input.actor &&
      input.actor.isActive &&
      input.actor.role === "customer" &&
      match.booking.userId &&
      match.booking.userId === input.actor.id,
  );

  let hasValidMagicLink = false;
  if (!isOwnerCustomerSession && isPlausibleMagicLinkToken(input.magicToken)) {
    const tokenHash = hashMagicLinkToken(input.magicToken.trim());
    const tokenRows = await db
      .select({ id: bookingAccessTokens.id })
      .from(bookingAccessTokens)
      .where(
        and(
          eq(bookingAccessTokens.bookingId, match.booking.id),
          eq(bookingAccessTokens.tokenHash, tokenHash),
          gt(bookingAccessTokens.expiresAt, sql`now()`),
        ),
      );
    hasValidMagicLink = tokenRows.length > 0;
  }

  if (!isOwnerCustomerSession && !hasValidMagicLink) {
    throw new DomainError("FORBIDDEN", "Not authorized to download documents for this booking");
  }

  return renderB2cDocument(
    db,
    match.booking,
    { departureDate: match.departureDate, returnDate: match.returnDate },
    docType,
  );
}

/**
 * Generates either a B2C or B2B Commercial Invoice / Payment Receipt PDF for Operations & Finance Admin.
 */
export async function generateAdminBookingDocumentPdf(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
  rawDocType: string,
): Promise<
  GeneratedPdfResult<
    | B2cCommercialInvoicePdfDto
    | B2cPaymentReceiptPdfDto
    | B2bCommercialInvoicePdfDto
    | B2bPaymentReceiptPdfDto
  >
> {
  assertAdmin(actor);
  const bookingId = uuidSchema.parse(rawBookingId);
  const docType = financialDocumentTypeSchema.parse(rawDocType);

  const rows = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(eq(bookings.id, bookingId));

  const match = rows[0];
  if (!match) {
    throw new DomainError("BOOKING_NOT_FOUND", "Booking not found");
  }

  if (match.booking.bookingChannel === "b2b_partner" && match.booking.partnerAgencyId) {
    const [agency] = await db
      .select()
      .from(partnerAgencies)
      .where(eq(partnerAgencies.id, match.booking.partnerAgencyId));
    if (!agency) {
      throw new DomainError("AGENCY_NOT_FOUND", "Partner agency not found");
    }
    return renderB2bDocument(
      db,
      match.booking,
      { departureDate: match.departureDate, returnDate: match.returnDate },
      agency,
      docType,
    );
  }

  return renderB2cDocument(
    db,
    match.booking,
    { departureDate: match.departureDate, returnDate: match.returnDate },
    docType,
  );
}

/* Request-scoped wrappers for Route Handlers */

export async function generatePartnerBookingDocumentPdfForCurrentRequest(
  bookingId: string,
  docType: string,
) {
  const actor = await getCurrentSessionUser();
  return generatePartnerBookingDocumentPdf(requireConfiguredDb(), actor, bookingId, docType);
}

export async function generateB2cBookingDocumentPdfForCurrentRequest(
  bookingId: string,
  docType: string,
  magicToken?: string | null,
) {
  const actor = await getCurrentSessionUser();
  return generateB2cBookingDocumentPdf(requireConfiguredDb(), {
    actor,
    magicToken,
    rawBookingId: bookingId,
    rawDocType: docType,
  });
}

export async function generateAdminBookingDocumentPdfForCurrentRequest(
  bookingId: string,
  docType: string,
) {
  const actor = await getCurrentSessionUser();
  return generateAdminBookingDocumentPdf(requireConfiguredDb(), actor, bookingId, docType);
}
