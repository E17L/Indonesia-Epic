import "server-only";
import { createHash } from "node:crypto";
import type { BookingStatus } from "@/server/db/schema";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const STANDARD_REF_MATCH = /^TRV-(\d{6})\d{2}-([0-9A-Z]{6})$/;

function toJakartaYearMonth(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}${month}`;
}

function deterministicSuffix6(seed: string): string {
  const digest = createHash("sha256").update(seed, "utf8").digest();
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CROCKFORD[(digest[i] ?? 0) % CROCKFORD.length];
  }
  return out;
}

/**
 * Placeholder Commercial Invoice numbering (`DECISIONS.md` B-10):
 * `INV-YYYYMM-XXXXXX` (deterministic per booking).
 */
export function formatCommercialInvoiceNumber(
  bookingReference: string,
  bookingId: string,
  createdAt: Date,
): string {
  const match = STANDARD_REF_MATCH.exec(bookingReference.trim().toUpperCase());
  if (match) {
    return `INV-${match[1]}-${match[2]}`;
  }
  return `INV-${toJakartaYearMonth(createdAt)}-${deterministicSuffix6(`inv:${bookingId}`)}`;
}

/**
 * Placeholder Payment Receipt numbering (`DECISIONS.md` B-10):
 * `RCP-YYYYMM-XXXXXX` (deterministic per settled payment).
 */
export function formatPaymentReceiptNumber(
  bookingReference: string,
  paymentId: string,
  paidAt: Date,
): string {
  const match = STANDARD_REF_MATCH.exec(bookingReference.trim().toUpperCase());
  const ym = toJakartaYearMonth(paidAt);
  if (match) {
    return `RCP-${ym}-${match[2]}`;
  }
  return `RCP-${ym}-${deterministicSuffix6(`rcp:${paymentId}`)}`;
}

/* ------------------------------------------------------------------ */
/* B2C Structural DTOs — ZERO B2B net-price / tier / margin fields     */
/* (`ADR-08`: structurally isolated from partner contract pricing)     */
/* ------------------------------------------------------------------ */

export interface B2cDocumentLineItemDto {
  description: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface B2cCommercialInvoicePdfDto {
  channel: "b2c";
  documentType: "invoice";
  documentNumber: string;
  issuedAt: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  billedToName: string;
  billedToEmail: string;
  billedToPhone: string;
  currency: string;
  lineItems: B2cDocumentLineItemDto[];
  totalAmount: number;
  paymentStatus: "unpaid" | "paid";
  paymentMethodLabel: string;
  paymentReference: string | null;
}

export interface B2cPaymentReceiptPdfDto {
  channel: "b2c";
  documentType: "receipt";
  documentNumber: string;
  invoiceNumber: string;
  issuedAt: string;
  paidAt: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  receivedFromName: string;
  receivedFromEmail: string;
  receivedFromPhone: string;
  currency: string;
  lineItems: B2cDocumentLineItemDto[];
  amountPaid: number;
  paymentMethodLabel: string;
  paymentReference: string;
}

/* ------------------------------------------------------------------ */
/* B2B Partner Structural DTOs — isolated strictly to partner & admin  */
/* ------------------------------------------------------------------ */

export interface B2bDocumentLineItemDto {
  description: string;
  quantity: number;
  unitRetailPrice: number;
  unitNetPrice: number;
  netSubtotal: number;
}

export interface BankSettlementInstructionsDto {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface B2bCommercialInvoicePdfDto {
  channel: "b2b";
  documentType: "invoice";
  documentNumber: string;
  issuedAt: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  bookingStatus: BookingStatus;
  agencyName: string;
  agencyLegalName: string | null;
  agencyCode: string;
  agencyTaxIdNpwp: string | null;
  agencyContactEmail: string;
  agencyContactPhone: string;
  agencyAddress: string | null;
  pricingTierSnapshot: string | null;
  appliedDiscountPercent: number | null;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  endTravelerLeadName: string;
  currency: string;
  lineItems: B2bDocumentLineItemDto[];
  totalRetailAmount: number;
  totalNetAmount: number;
  estimatedPartnerMargin: number;
  paymentMethod: "doku" | "bank_transfer_manual";
  paymentInvoiceNumber: string;
  bankTransferReference: string | null;
  paymentStatus: "unpaid" | "paid";
  holdExpiresAt: string | null;
  bankInstructions: BankSettlementInstructionsDto | null;
}

export interface B2bPaymentReceiptPdfDto {
  channel: "b2b";
  documentType: "receipt";
  documentNumber: string;
  invoiceNumber: string;
  issuedAt: string;
  paidAt: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  bookingStatus: BookingStatus;
  agencyName: string;
  agencyLegalName: string | null;
  agencyCode: string;
  agencyTaxIdNpwp: string | null;
  agencyContactEmail: string;
  pricingTierSnapshot: string | null;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  endTravelerLeadName: string;
  currency: string;
  lineItems: B2bDocumentLineItemDto[];
  totalNetPaid: number;
  paymentMethod: "doku" | "bank_transfer_manual";
  paymentInvoiceNumber: string;
  settlementReference: string;
}
