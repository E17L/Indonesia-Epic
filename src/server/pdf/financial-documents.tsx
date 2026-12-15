import "server-only";
import { inflateSync } from "node:zlib";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type {
  B2bCommercialInvoicePdfDto,
  B2bPaymentReceiptPdfDto,
  B2cCommercialInvoicePdfDto,
  B2cPaymentReceiptPdfDto,
} from "@/server/pdf/document-dtos";
import { appTheme } from "@/theme/theme";

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontFamily: "Helvetica",
    fontSize: 10,
    color: appTheme.colors.inkPrimary,
    backgroundColor: appTheme.colors.surface,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 2,
    borderBottomColor: appTheme.colors.brand,
    paddingBottom: 12,
    marginBottom: 16,
  },
  brandTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 16,
    color: appTheme.colors.brand,
  },
  brandSubtitle: {
    fontSize: 9,
    color: appTheme.colors.inkSecondary,
    marginTop: 2,
  },
  docBadgeWrap: {
    alignItems: "flex-end",
  },
  docHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 14,
    color: appTheme.colors.inkPrimary,
  },
  docNumber: {
    fontFamily: "Courier",
    fontSize: 10,
    marginTop: 3,
    color: appTheme.colors.inkPrimary,
  },
  statusChipPaid: {
    marginTop: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
    backgroundColor: appTheme.colors.statusAvailableBg,
    color: appTheme.colors.statusAvailableInk,
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
  },
  statusChipUnpaid: {
    marginTop: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
    backgroundColor: appTheme.colors.statusWarningBg,
    color: appTheme.colors.statusWarningInk,
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
  },
  twoCol: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 12,
  },
  card: {
    flex: 1,
    padding: 10,
    backgroundColor: appTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: appTheme.colors.border,
  },
  sectionLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    color: appTheme.colors.inkSecondary,
    marginBottom: 4,
  },
  boldLine: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    marginBottom: 2,
  },
  line: {
    fontSize: 9,
    color: appTheme.colors.inkProse,
    marginBottom: 2,
  },
  monoLine: {
    fontFamily: "Courier",
    fontSize: 9,
    color: appTheme.colors.inkPrimary,
    marginBottom: 2,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: appTheme.colors.heroGradientStart,
    color: appTheme.colors.inkOnHero,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: appTheme.colors.border,
    paddingVertical: 7,
    paddingHorizontal: 8,
    fontSize: 9,
  },
  colDesc: { flex: 3 },
  colQty: { flex: 1, textAlign: "right" },
  colUnit: { flex: 1.5, textAlign: "right" },
  colTotal: { flex: 1.5, textAlign: "right" },
  totalsBox: {
    marginTop: 12,
    alignSelf: "flex-end",
    width: 240,
    padding: 10,
    backgroundColor: appTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: appTheme.colors.border,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  grandTotalLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
  },
  grandTotalValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    color: appTheme.colors.brand,
  },
  noticeBox: {
    marginTop: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: appTheme.colors.border,
    backgroundColor: appTheme.colors.background,
  },
  footer: {
    marginTop: 24,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: appTheme.colors.border,
    fontSize: 8,
    color: appTheme.colors.inkSecondary,
  },
});

function B2cCommercialInvoiceDocument({ dto }: { dto: B2cCommercialInvoicePdfDto }) {
  return (
    <Document
      title={`Commercial Invoice ${dto.documentNumber}`}
      author="Indonesia Epic"
      subject={`B2C Invoice ${dto.bookingReference}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTitle}>INDONESIA EPIC</Text>
            <Text style={styles.brandSubtitle}>PT Indonesia Epic Tours &amp; Travel</Text>
          </View>
          <View style={styles.docBadgeWrap}>
            <Text style={styles.docHeading}>COMMERCIAL INVOICE</Text>
            <Text style={styles.docNumber}>{dto.documentNumber}</Text>
            <Text
              style={
                dto.paymentStatus === "paid" ? styles.statusChipPaid : styles.statusChipUnpaid
              }
            >
              {dto.paymentStatus === "paid" ? "PAID" : "UNPAID"}
            </Text>
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>BILLED TO</Text>
            <Text style={styles.boldLine}>{dto.billedToName}</Text>
            <Text style={styles.line}>{dto.billedToEmail}</Text>
            <Text style={styles.line}>{dto.billedToPhone}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>RESERVATION SUMMARY</Text>
            <Text style={styles.monoLine}>Booking Ref: {dto.bookingReference}</Text>
            <Text style={styles.line}>Issued (WIB): {formatCutoffWib(dto.issuedAt, "en")}</Text>
            <Text style={styles.line}>Package: {dto.packageTitle}</Text>
            <Text style={styles.line}>
              Travel Dates: {formatShortDate(dto.departureDate, "en")} -{" "}
              {formatShortDate(dto.returnDate, "en")}
            </Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Pax</Text>
          <Text style={styles.colUnit}>Unit Price</Text>
          <Text style={styles.colTotal}>Subtotal</Text>
        </View>
        {dto.lineItems.map((item, index) => (
          <View key={`${item.description}-${index}`} style={styles.tableRow}>
            <Text style={styles.colDesc}>{item.description}</Text>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colUnit}>
              {formatCurrency(item.unitPrice, dto.currency, "en")}
            </Text>
            <Text style={styles.colTotal}>
              {formatCurrency(item.subtotal, dto.currency, "en")}
            </Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.grandTotalLabel}>Total Amount</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrency(dto.totalAmount, dto.currency, "en")}
            </Text>
          </View>
          <Text style={styles.line}>Payment Method: {dto.paymentMethodLabel}</Text>
          {dto.paymentReference ? (
            <Text style={styles.monoLine}>Payment Ref: {dto.paymentReference}</Text>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text>
            Official B2C Commercial Invoice for {dto.bookingReference}. Prices are frozen at
            checkout in {dto.currency}.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

function B2cPaymentReceiptDocument({ dto }: { dto: B2cPaymentReceiptPdfDto }) {
  return (
    <Document
      title={`Payment Receipt ${dto.documentNumber}`}
      author="Indonesia Epic"
      subject={`B2C Receipt ${dto.bookingReference}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTitle}>INDONESIA EPIC</Text>
            <Text style={styles.brandSubtitle}>Official Payment Receipt</Text>
          </View>
          <View style={styles.docBadgeWrap}>
            <Text style={styles.docHeading}>PAYMENT RECEIPT</Text>
            <Text style={styles.docNumber}>{dto.documentNumber}</Text>
            <Text style={styles.statusChipPaid}>PAID IN FULL</Text>
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>RECEIVED FROM</Text>
            <Text style={styles.boldLine}>{dto.receivedFromName}</Text>
            <Text style={styles.line}>{dto.receivedFromEmail}</Text>
            <Text style={styles.line}>{dto.receivedFromPhone}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>SETTLEMENT DETAILS</Text>
            <Text style={styles.monoLine}>Booking Ref: {dto.bookingReference}</Text>
            <Text style={styles.monoLine}>Invoice No: {dto.invoiceNumber}</Text>
            <Text style={styles.monoLine}>Gateway Ref: {dto.paymentReference}</Text>
            <Text style={styles.line}>Settled (WIB): {formatCutoffWib(dto.paidAt, "en")}</Text>
          </View>
        </View>

        <View style={styles.noticeBox}>
          <Text style={styles.boldLine}>{dto.packageTitle}</Text>
          <Text style={styles.line}>
            Travel Dates: {formatShortDate(dto.departureDate, "en")} -{" "}
            {formatShortDate(dto.returnDate, "en")}
          </Text>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Pax</Text>
          <Text style={styles.colUnit}>Unit Price</Text>
          <Text style={styles.colTotal}>Subtotal</Text>
        </View>
        {dto.lineItems.map((item, index) => (
          <View key={`${item.description}-${index}`} style={styles.tableRow}>
            <Text style={styles.colDesc}>{item.description}</Text>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colUnit}>
              {formatCurrency(item.unitPrice, dto.currency, "en")}
            </Text>
            <Text style={styles.colTotal}>
              {formatCurrency(item.subtotal, dto.currency, "en")}
            </Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.grandTotalLabel}>Total Paid</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrency(dto.amountPaid, dto.currency, "en")}
            </Text>
          </View>
          <Text style={styles.line}>Method: {dto.paymentMethodLabel}</Text>
        </View>

        <View style={styles.footer}>
          <Text>
            Verified electronic payment receipt for reservation {dto.bookingReference}. Thank you
            for traveling with Indonesia Epic.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

function B2bCommercialInvoiceDocument({ dto }: { dto: B2bCommercialInvoicePdfDto }) {
  return (
    <Document
      title={`B2B Commercial Invoice ${dto.documentNumber}`}
      author="Indonesia Epic"
      subject={`B2B Partner Invoice ${dto.bookingReference}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTitle}>INDONESIA EPIC · B2B PARTNER HUB</Text>
            <Text style={styles.brandSubtitle}>Confidential Partner Net-Rate Invoice</Text>
          </View>
          <View style={styles.docBadgeWrap}>
            <Text style={styles.docHeading}>B2B COMMERCIAL INVOICE</Text>
            <Text style={styles.docNumber}>{dto.documentNumber}</Text>
            <Text
              style={
                dto.paymentStatus === "paid" ? styles.statusChipPaid : styles.statusChipUnpaid
              }
            >
              {dto.paymentStatus === "paid" ? "PAID" : "AWAITING SETTLEMENT"}
            </Text>
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>BILLED TO PARTNER AGENCY</Text>
            <Text style={styles.boldLine}>{dto.agencyLegalName ?? dto.agencyName}</Text>
            <Text style={styles.monoLine}>Agency Code: {dto.agencyCode}</Text>
            {dto.agencyTaxIdNpwp ? (
              <Text style={styles.line}>NPWP: {dto.agencyTaxIdNpwp}</Text>
            ) : null}
            <Text style={styles.line}>{dto.agencyContactEmail}</Text>
            <Text style={styles.line}>{dto.agencyContactPhone}</Text>
            {dto.agencyAddress ? <Text style={styles.line}>{dto.agencyAddress}</Text> : null}
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>BOOKING &amp; CONTRACT SNAPSHOT</Text>
            <Text style={styles.monoLine}>Booking Ref: {dto.bookingReference}</Text>
            {dto.agencyBookingRef ? (
              <Text style={styles.monoLine}>Partner Ref: {dto.agencyBookingRef}</Text>
            ) : null}
            <Text style={styles.line}>
              Contract Tier: {dto.pricingTierSnapshot ?? "Partner Contract"}
              {dto.appliedDiscountPercent !== null ? ` (${dto.appliedDiscountPercent}%)` : ""}
            </Text>
            <Text style={styles.line}>Lead Traveler: {dto.endTravelerLeadName}</Text>
            <Text style={styles.line}>Package: {dto.packageTitle}</Text>
            <Text style={styles.line}>
              Dates: {formatShortDate(dto.departureDate, "en")} -{" "}
              {formatShortDate(dto.returnDate, "en")}
            </Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Pax</Text>
          <Text style={styles.colUnit}>Retail Rate</Text>
          <Text style={styles.colUnit}>Partner Net</Text>
          <Text style={styles.colTotal}>Net Subtotal</Text>
        </View>
        {dto.lineItems.map((item, index) => (
          <View key={`${item.description}-${index}`} style={styles.tableRow}>
            <Text style={styles.colDesc}>{item.description}</Text>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colUnit}>
              {formatCurrency(item.unitRetailPrice, dto.currency, "en")}
            </Text>
            <Text style={styles.colUnit}>
              {formatCurrency(item.unitNetPrice, dto.currency, "en")}
            </Text>
            <Text style={styles.colTotal}>
              {formatCurrency(item.netSubtotal, dto.currency, "en")}
            </Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.line}>Public Retail Value</Text>
            <Text style={styles.line}>
              {formatCurrency(dto.totalRetailAmount, dto.currency, "en")}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.line}>Estimated Partner Margin</Text>
            <Text style={styles.line}>
              {formatCurrency(dto.estimatedPartnerMargin, dto.currency, "en")}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.grandTotalLabel}>Net Payable</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrency(dto.totalNetAmount, dto.currency, "en")}
            </Text>
          </View>
          <Text style={styles.monoLine}>Settlement Ref: {dto.paymentInvoiceNumber}</Text>
          {dto.bankTransferReference ? (
            <Text style={styles.monoLine}>Submitted Wire Ref: {dto.bankTransferReference}</Text>
          ) : null}
        </View>

        {dto.bankInstructions && dto.paymentStatus === "unpaid" ? (
          <View style={styles.noticeBox}>
            <Text style={styles.sectionLabel}>MANUAL BANK TRANSFER INSTRUCTIONS</Text>
            <Text style={styles.boldLine}>
              {dto.bankInstructions.bankName} — {dto.bankInstructions.accountNumber}
            </Text>
            <Text style={styles.line}>Account Holder: {dto.bankInstructions.accountHolder}</Text>
            <Text style={styles.line}>
              Quote settlement reference {dto.paymentInvoiceNumber} when wiring funds.
            </Text>
            {dto.holdExpiresAt ? (
              <Text style={styles.line}>
                Seat Hold Expires (WIB): {formatCutoffWib(dto.holdExpiresAt, "en")}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footer}>
          <Text>
            CONFIDENTIAL B2B PARTNER DOCUMENT — Contains wholesale net contract pricing for{" "}
            {dto.agencyName}. Do not distribute to end travelers.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

function B2bPaymentReceiptDocument({ dto }: { dto: B2bPaymentReceiptPdfDto }) {
  return (
    <Document
      title={`B2B Payment Receipt ${dto.documentNumber}`}
      author="Indonesia Epic"
      subject={`B2B Partner Receipt ${dto.bookingReference}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTitle}>INDONESIA EPIC · B2B PARTNER HUB</Text>
            <Text style={styles.brandSubtitle}>Confidential Partner Settlement Receipt</Text>
          </View>
          <View style={styles.docBadgeWrap}>
            <Text style={styles.docHeading}>B2B PAYMENT RECEIPT</Text>
            <Text style={styles.docNumber}>{dto.documentNumber}</Text>
            <Text style={styles.statusChipPaid}>SETTLED IN FULL</Text>
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>RECEIVED FROM PARTNER AGENCY</Text>
            <Text style={styles.boldLine}>{dto.agencyLegalName ?? dto.agencyName}</Text>
            <Text style={styles.monoLine}>Agency Code: {dto.agencyCode}</Text>
            {dto.agencyTaxIdNpwp ? (
              <Text style={styles.line}>NPWP: {dto.agencyTaxIdNpwp}</Text>
            ) : null}
            <Text style={styles.line}>{dto.agencyContactEmail}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>VERIFIED SETTLEMENT</Text>
            <Text style={styles.monoLine}>Booking Ref: {dto.bookingReference}</Text>
            <Text style={styles.monoLine}>Invoice No: {dto.invoiceNumber}</Text>
            <Text style={styles.monoLine}>Payment Invoice: {dto.paymentInvoiceNumber}</Text>
            <Text style={styles.monoLine}>Reference: {dto.settlementReference}</Text>
            <Text style={styles.line}>Settled (WIB): {formatCutoffWib(dto.paidAt, "en")}</Text>
          </View>
        </View>

        <View style={styles.noticeBox}>
          <Text style={styles.boldLine}>
            {dto.packageTitle} · Lead Traveler: {dto.endTravelerLeadName}
          </Text>
          <Text style={styles.line}>
            Travel Dates: {formatShortDate(dto.departureDate, "en")} -{" "}
            {formatShortDate(dto.returnDate, "en")} · Tier:{" "}
            {dto.pricingTierSnapshot ?? "Partner Contract"}
          </Text>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Pax</Text>
          <Text style={styles.colUnit}>Partner Net</Text>
          <Text style={styles.colTotal}>Net Subtotal</Text>
        </View>
        {dto.lineItems.map((item, index) => (
          <View key={`${item.description}-${index}`} style={styles.tableRow}>
            <Text style={styles.colDesc}>{item.description}</Text>
            <Text style={styles.colQty}>{item.quantity}</Text>
            <Text style={styles.colUnit}>
              {formatCurrency(item.unitNetPrice, dto.currency, "en")}
            </Text>
            <Text style={styles.colTotal}>
              {formatCurrency(item.netSubtotal, dto.currency, "en")}
            </Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.grandTotalLabel}>Net Amount Settled</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrency(dto.totalNetPaid, dto.currency, "en")}
            </Text>
          </View>
          <Text style={styles.line}>
            Channel:{" "}
            {dto.paymentMethod === "bank_transfer_manual"
              ? "Verified Manual Bank Transfer"
              : "DOKU Instant Payment"}
          </Text>
        </View>

        <View style={styles.footer}>
          <Text>
            CONFIDENTIAL B2B PARTNER RECEIPT — Verified wholesale settlement for {dto.agencyName}.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderB2cInvoicePdf(dto: B2cCommercialInvoicePdfDto): Promise<Buffer> {
  return renderToBuffer(<B2cCommercialInvoiceDocument dto={dto} />);
}

export async function renderB2cReceiptPdf(dto: B2cPaymentReceiptPdfDto): Promise<Buffer> {
  return renderToBuffer(<B2cPaymentReceiptDocument dto={dto} />);
}

export async function renderB2bInvoicePdf(dto: B2bCommercialInvoicePdfDto): Promise<Buffer> {
  return renderToBuffer(<B2bCommercialInvoiceDocument dto={dto} />);
}

export async function renderB2bReceiptPdf(dto: B2bPaymentReceiptPdfDto): Promise<Buffer> {
  return renderToBuffer(<B2bPaymentReceiptDocument dto={dto} />);
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function decodePdfTjArray(arrayBody: string): string {
  let out = "";
  const tokenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F]+)>|(-?\d+(?:\.\d+)?)/g;
  for (const m of arrayBody.matchAll(tokenRegex)) {
    if (m[1] !== undefined) {
      out += decodePdfLiteralString(m[1]);
    } else if (m[2] !== undefined) {
      const hex = m[2];
      if (hex.length % 2 === 0) {
        out += Buffer.from(hex, "hex").toString("latin1");
      }
    } else if (m[3] !== undefined) {
      // PDF spec ISO 32000-1 §9.4.3: negative kerning offsets <= -180 thousandths of em represent inter-word spaces.
      const offset = Number(m[3]);
      if (offset <= -180 && !out.endsWith(" ")) {
        out += " ";
      }
    }
  }
  return out;
}

/**
 * Decompresses FlateDecode PDF streams and decodes rendered PDF text operators
 * (`[...] TJ` kerning runs and `(...) Tj` / `<...> Tj` strings) so automated tests
 * can assert directly on generated serverless PDF bytes without headless Chromium.
 */
export function extractTextFromPdfBuffer(pdfBuffer: Buffer): string {
  const rawLatin1 = pdfBuffer.toString("latin1");
  const inflatedStreams: string[] = [];

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const match of rawLatin1.matchAll(streamRegex)) {
    const body = match[1];
    if (!body) continue;
    try {
      inflatedStreams.push(inflateSync(Buffer.from(body, "latin1")).toString("latin1"));
    } catch {
      inflatedStreams.push(body);
    }
  }

  const lines: string[] = [];
  for (const stream of inflatedStreams) {
    const opRegex =
      /\[([^\]]+)\]\s*TJ|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|<([0-9a-fA-F]+)>\s*Tj/g;
    for (const op of stream.matchAll(opRegex)) {
      if (op[1] !== undefined) {
        lines.push(decodePdfTjArray(op[1]));
      } else if (op[2] !== undefined) {
        lines.push(decodePdfLiteralString(op[2]));
      } else if (op[3] !== undefined && op[3].length % 2 === 0) {
        lines.push(Buffer.from(op[3], "hex").toString("latin1"));
      }
    }
  }

  return lines.join(" ").replace(/\s+/g, " ").trim();
}
