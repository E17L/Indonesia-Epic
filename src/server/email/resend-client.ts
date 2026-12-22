import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatShortDate } from "@/lib/formatters";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";

export type EmailTemplateName =
  | "booking_confirmation"
  | "late_payment_refund_pending"
  | "guest_magic_link"
  | "partner_application_received"
  | "partner_status_updated"
  | "partner_staff_invitation"
  | "partner_bank_transfer_instructions";

export interface BookingEmailPayload {
  bookingReference: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  adultCount: number;
  childCount: number;
  totalAmount: number;
  currency: string;
  contactName: string;
  /** When true, outbox mints a fresh SHA-256-hashed token at send time (raw token is never stored in DB). */
  includeGuestMagicLink?: boolean;
  publicOrigin?: string;
  paymentInvoiceNumber?: string;
  expiresAt?: string;
}

export interface PartnerLifecycleEmailPayload {
  companyName: string;
  agencyCode: string;
  status?: "approved" | "rejected" | "suspended";
  tierName?: string;
  reason?: string | null;
  invitationId?: string;
  inviterName?: string;
  invitedRole?: "agency_admin" | "agency_agent";
  partnerOrigin?: string;
}

export type OutboxEmailPayload = BookingEmailPayload | PartnerLifecycleEmailPayload;

export interface OutboundEmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailTransport = (msg: OutboundEmailMessage) => Promise<{ providerMessageId: string }>;

export interface MailingListContactInput {
  email: string;
  locale: AppLocale;
  source: string;
}

export type MailingListSyncTransport = (
  input: MailingListContactInput,
) => Promise<{ contactId: string | null }>;

let customTransportForTests: EmailTransport | null = null;
let customAudienceSyncForTests: MailingListSyncTransport | null = null;

export function setEmailTransportForTests(transport: EmailTransport | null): void {
  customTransportForTests = transport;
}

export function setMailingListSyncForTests(transport: MailingListSyncTransport | null): void {
  customAudienceSyncForTests = transport;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Renders localized (`en` / `id`) transactional emails from strictly safe DTO fields.
 */
export function renderPartnerEmailTemplate(
  templateName:
    | "partner_application_received"
    | "partner_status_updated"
    | "partner_staff_invitation",
  payload: PartnerLifecycleEmailPayload,
  runtimeContext?: { invitationUrl?: string },
): { subject: string; html: string; text: string } {
  const safeCompany = escapeHtml(payload.companyName);
  const safeCode = escapeHtml(payload.agencyCode);

  if (templateName === "partner_application_received") {
    const subject = `B2B Partner Application Received (${payload.agencyCode}) — ${payload.companyName}`;
    const text = `Hello ${payload.companyName},\n\nWe have received your B2B Partner Hub application (Reference: ${payload.agencyCode}). Our operations team will review your registration and email you once approved.`;
    const html = `<p>Hello <strong>${safeCompany}</strong>,</p><p>We have received your B2B Partner Hub application (Code: <code>${safeCode}</code>). Our operations team will review your registration and notify you once approved.</p>`;
    return { subject, html, text };
  }

  if (templateName === "partner_staff_invitation") {
    const inviter = escapeHtml(payload.inviterName ?? "Agency Administrator");
    const roleLabel = payload.invitedRole === "agency_admin" ? "Agency Admin" : "Booking Agent";
    const inviteUrl = runtimeContext?.invitationUrl ?? "";
    const safeUrl = escapeHtml(inviteUrl);
    const subject = `Invitation to Join ${payload.companyName} on Indonesia Epic Partner Hub`;
    const text = `${payload.inviterName ?? "Your administrator"} invited you to join ${payload.companyName} as ${roleLabel}.\nAccept invitation: ${inviteUrl}`;
    const html = `<p><strong>${inviter}</strong> invited you to join <strong>${safeCompany}</strong> as <strong>${escapeHtml(roleLabel)}</strong> on the Indonesia Epic B2B Partner Hub.</p>${safeUrl ? `<p><a href="${safeUrl}">Accept Partner Invitation</a></p>` : ""}`;
    return { subject, html, text };
  }

  const statusLabel = (payload.status ?? "approved").toUpperCase();
  const tierPart = payload.tierName ? ` (Assigned Tier: ${payload.tierName})` : "";
  const reasonPart = payload.reason ? `\nNote: ${payload.reason}` : "";
  const subject = `B2B Partner Account ${statusLabel} (${payload.agencyCode}) — ${payload.companyName}`;
  const text = `Hello ${payload.companyName},\n\nYour B2B Partner Agency status is now ${statusLabel}${tierPart}.${reasonPart}`;
  const html = `<p>Hello <strong>${safeCompany}</strong>,</p><p>Your B2B Partner Agency status is now <strong>${escapeHtml(statusLabel)}</strong>${payload.tierName ? ` (Assigned Tier: <strong>${escapeHtml(payload.tierName)}</strong>)` : ""}.</p>${payload.reason ? `<p>Note: ${escapeHtml(payload.reason)}</p>` : ""}`;
  return { subject, html, text };
}

export function renderBookingEmailTemplate(
  templateName: EmailTemplateName,
  locale: AppLocale,
  payload: BookingEmailPayload,
  runtimeContext?: { magicLinkUrl?: string },
): { subject: string; html: string; text: string } {
  const formattedTotal = formatCurrency(payload.totalAmount, payload.currency, locale);
  const dep = formatShortDate(payload.departureDate, locale);
  const ret = formatShortDate(payload.returnDate, locale);
  const safeName = escapeHtml(payload.contactName);
  const safeTitle = escapeHtml(payload.packageTitle);
  const safeRef = escapeHtml(payload.bookingReference);
  const magicLinkUrl = runtimeContext?.magicLinkUrl;
  const safeMagicUrl = magicLinkUrl ? escapeHtml(magicLinkUrl) : null;

  if (templateName === "partner_bank_transfer_instructions") {
    const inv = escapeHtml(payload.paymentInvoiceNumber ?? payload.bookingReference);
    const subject = `[B2B Manual Bank Transfer] ${payload.bookingReference} — ${payload.packageTitle}`;
    const text = [
      `B2B Partner Reservation Created (24-Hour Seat Hold)`,
      `Booking Reference: ${payload.bookingReference}`,
      `Settlement Reference: ${payload.paymentInvoiceNumber ?? payload.bookingReference}`,
      `Tour Package: ${payload.packageTitle} (${dep} - ${ret})`,
      `Travelers: ${payload.adultCount} Adult(s), ${payload.childCount} Child(ren)`,
      `Net Payable Amount: ${formattedTotal}`,
      ``,
      `Transfer the exact net payable amount quoting reference ${payload.paymentInvoiceNumber ?? payload.bookingReference}. Our finance team will verify and confirm the booking.`,
    ].join("\n");
    const html = `<p><strong>B2B Partner Reservation Created (24-Hour Seat Hold)</strong></p><ul><li><strong>Booking Reference:</strong> <code>${safeRef}</code></li><li><strong>Settlement Reference:</strong> <code>${inv}</code></li><li><strong>Tour Package:</strong> ${safeTitle} (${escapeHtml(dep)} – ${escapeHtml(ret)})</li><li><strong>Travelers:</strong> ${payload.adultCount} Adult(s), ${payload.childCount} Child(ren)</li><li><strong>Net Payable Amount:</strong> ${escapeHtml(formattedTotal)}</li></ul><p>Please transfer the exact net payable amount quoting <code>${inv}</code>. Operations &amp; Finance will confirm your booking upon receipt.</p>`;
    return { subject, html, text };
  }

  if (templateName === "guest_magic_link") {
    if (locale === "id") {
      const subject = `Tautan Akses Pemesanan ${payload.bookingReference} — ${payload.packageTitle}`;
      const text = `Halo ${payload.contactName},\n\nGunakan tautan aman berikut untuk melihat detail pemesanan, status pembayaran, dan melengkapi data peserta tur Anda (${payload.bookingReference}):\n${magicLinkUrl ?? ""}`;
      const html = `<p>Halo <strong>${safeName}</strong>,</p><p>Gunakan tautan aman berikut untuk membuka rincian pemesanan <strong>${safeTitle}</strong> (<code>${safeRef}</code>) dan melengkapi data identitas peserta:</p>${safeMagicUrl ? `<p><a href="${safeMagicUrl}">Buka Detail Pemesanan</a></p>` : ""}`;
      return { subject, html, text };
    }
    const subject = `Your Booking Access Link (${payload.bookingReference}) — ${payload.packageTitle}`;
    const text = `Hello ${payload.contactName},\n\nUse this secure link to view your reservation details, itinerary, and participant manifest (${payload.bookingReference}):\n${magicLinkUrl ?? ""}`;
    const html = `<p>Hello <strong>${safeName}</strong>,</p><p>Use the secure link below to view your reservation for <strong>${safeTitle}</strong> (<code>${safeRef}</code>) and complete traveler details:</p>${safeMagicUrl ? `<p><a href="${safeMagicUrl}">View Reservation Details</a></p>` : ""}`;
    return { subject, html, text };
  }

  if (templateName === "late_payment_refund_pending") {
    if (locale === "id") {
      const subject = `[${payload.bookingReference}] Pembayaran Diterima Setelah Kedaluwarsa — Proses Refund`;
      const text = `Halo ${payload.contactName},\n\nPembayaran sebesar ${formattedTotal} untuk ${payload.packageTitle} (${payload.bookingReference}) diterima setelah batas waktu reservasi habis dan kuota jadwal telah penuh. Tim keuangan kami sedang memproses pengembalian dana Anda.`;
      const html = `<p>Halo <strong>${safeName}</strong>,</p><p>Pembayaran sebesar <strong>${escapeHtml(formattedTotal)}</strong> untuk <strong>${safeTitle}</strong> (<code>${safeRef}</code>) diterima setelah masa tunggu reservasi berakhir dan kursi jadwal telah penuh.</p><p>Tim keuangan kami telah menjadwalkan pengembalian dana penuh dan akan menghubungi Anda segera.</p>`;
      return { subject, html, text };
    }
    const subject = `[${payload.bookingReference}] Late Payment Received — Refund Initiated`;
    const text = `Hello ${payload.contactName},\n\nYour payment of ${formattedTotal} for ${payload.packageTitle} (${payload.bookingReference}) arrived after the reservation hold expired and the departure is now full. Our finance team has queued a full refund for you.`;
    const html = `<p>Hello <strong>${safeName}</strong>,</p><p>Your payment of <strong>${escapeHtml(formattedTotal)}</strong> for <strong>${safeTitle}</strong> (<code>${safeRef}</code>) arrived after the hold window expired and the departure is now full.</p><p>Our finance team has queued a full refund and will follow up shortly.</p>`;
    return { subject, html, text };
  }

  if (locale === "id") {
    const subject = `Konfirmasi Pemesanan ${payload.bookingReference} — ${payload.packageTitle}`;
    const text = [
      `Halo ${payload.contactName},`,
      ``,
      `Pembayaran Anda telah terverifikasi dan pemesanan Anda telah selesai dikonfirmasi.`,
      `Kode Booking: ${payload.bookingReference}`,
      `Paket Wisata: ${payload.packageTitle}`,
      `Tanggal: ${dep} - ${ret}`,
      `Peserta: ${payload.adultCount} Dewasa, ${payload.childCount} Anak`,
      `Total Dibayar: ${formattedTotal}`,
      ...(magicLinkUrl ? [``, `Lihat & kelola pemesanan Anda: ${magicLinkUrl}`] : []),
    ].join("\n");
    const html = `<p>Halo <strong>${safeName}</strong>,</p><p>Pembayaran Anda telah terverifikasi dan pemesanan Anda telah dikonfirmasi.</p><ul><li><strong>Kode Booking:</strong> <code>${safeRef}</code></li><li><strong>Paket Wisata:</strong> ${safeTitle}</li><li><strong>Tanggal:</strong> ${escapeHtml(dep)} – ${escapeHtml(ret)}</li><li><strong>Peserta:</strong> ${payload.adultCount} Dewasa, ${payload.childCount} Anak</li><li><strong>Total Dibayar:</strong> ${escapeHtml(formattedTotal)}</li></ul>${safeMagicUrl ? `<p><a href="${safeMagicUrl}">Lihat Detail &amp; E-Voucher Pemesanan</a></p>` : ""}`;
    return { subject, html, text };
  }

  const subject = `Booking Confirmed ${payload.bookingReference} — ${payload.packageTitle}`;
  const text = [
    `Hello ${payload.contactName},`,
    ``,
    `Your payment is verified and your reservation is confirmed.`,
    `Booking Reference: ${payload.bookingReference}`,
    `Tour Package: ${payload.packageTitle}`,
    `Dates: ${dep} - ${ret}`,
    `Travelers: ${payload.adultCount} Adult(s), ${payload.childCount} Child(ren)`,
    `Total Paid: ${formattedTotal}`,
    ...(magicLinkUrl ? [``, `View & manage your reservation: ${magicLinkUrl}`] : []),
  ].join("\n");
  const html = `<p>Hello <strong>${safeName}</strong>,</p><p>Your payment has been verified and your reservation is confirmed.</p><ul><li><strong>Booking Reference:</strong> <code>${safeRef}</code></li><li><strong>Tour Package:</strong> ${safeTitle}</li><li><strong>Dates:</strong> ${escapeHtml(dep)} – ${escapeHtml(ret)}</li><li><strong>Travelers:</strong> ${payload.adultCount} Adult(s), ${payload.childCount} Child(ren)</li><li><strong>Total Paid:</strong> ${escapeHtml(formattedTotal)}</li></ul>${safeMagicUrl ? `<p><a href="${safeMagicUrl}">View Reservation &amp; E-Voucher</a></p>` : ""}`;
  return { subject, html, text };
}

/** Dispatches an email via Resend REST API (`FR-17`). */
export async function sendTransactionalEmail(
  msg: OutboundEmailMessage,
): Promise<{ providerMessageId: string }> {
  if (customTransportForTests) {
    return customTransportForTests(msg);
  }

  const env = serverEnv();
  if (!env.RESEND_API_KEY) {
    if (process.env.NODE_ENV !== "production") {
      const fakeId = `dev-resend-${randomUUID()}`;
      logger.info("email.dev_dry_run", { subject: msg.subject, providerMessageId: fakeId });
      return { providerMessageId: fakeId };
    }
    throw new Error("RESEND_API_KEY is not configured");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    throw new Error(`Resend HTTP ${response.status}`);
  }

  const data = (await response.json()) as { id?: string };
  if (!data.id) {
    throw new Error("Resend response missing message id");
  }
  return { providerMessageId: data.id };
}

/**
 * Adds or updates a subscriber in the configured Resend Audience mailing list
 * (`POST https://api.resend.com/audiences/:audienceId/contacts`), and optionally
 * notifies `MAILING_LIST_WEBHOOK_URL` if configured.
 */
export async function syncContactToMailingList(
  input: MailingListContactInput,
): Promise<{ contactId: string | null; provider: "resend" | "webhook" | "none" }> {
  if (customAudienceSyncForTests) {
    const res = await customAudienceSyncForTests(input);
    return { contactId: res.contactId, provider: "resend" };
  }

  const env = serverEnv();
  let contactId: string | null = null;
  let provider: "resend" | "webhook" | "none" = "none";

  if (env.RESEND_API_KEY && env.RESEND_AUDIENCE_ID) {
    const response = await fetch(
      `https://api.resend.com/audiences/${encodeURIComponent(env.RESEND_AUDIENCE_ID)}/contacts`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: input.email,
          unsubscribed: false,
        }),
        signal: AbortSignal.timeout(8_000),
      },
    );

    if (!response.ok) {
      throw new Error(`Resend Audience HTTP ${response.status}`);
    }

    const data = (await response.json()) as { id?: string };
    contactId = data.id ?? null;
    provider = "resend";
  }

  if (env.MAILING_LIST_WEBHOOK_URL) {
    const webhookRes = await fetch(env.MAILING_LIST_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: input.email,
        locale: input.locale,
        source: input.source,
        subscribedAt: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(6_000),
    });

    if (!webhookRes.ok) {
      throw new Error(`Mailing list webhook HTTP ${webhookRes.status}`);
    }
    if (provider === "none") {
      provider = "webhook";
    }
  }

  return { contactId, provider };
}

/**
 * Verifies Resend (Svix) delivery webhook signatures (`whsec_<base64>` HMAC-SHA256).
 */
export function verifyResendWebhookSignature(input: {
  webhookSecret: string;
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  maxSkewSeconds?: number;
  nowMs?: number;
}): boolean {
  const { webhookSecret, rawBody, svixId, svixTimestamp, svixSignature } = input;
  if (!svixId || !svixTimestamp || !svixSignature) return false;
  if (!/^\d{9,12}$/.test(svixTimestamp.trim())) return false;

  const tsSec = Number(svixTimestamp.trim());
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSec - tsSec) > (input.maxSkewSeconds ?? 300)) return false;

  const rawKey = webhookSecret.startsWith("whsec_")
    ? webhookSecret.slice("whsec_".length)
    : webhookSecret;
  const keyBytes = Buffer.from(rawKey, "base64");
  if (keyBytes.length === 0) return false;

  const signedContent = `${svixId.trim()}.${tsSec}.${rawBody}`;
  const expectedBase64 = createHmac("sha256", keyBytes).update(signedContent, "utf8").digest("base64");
  const expectedBuf = Buffer.from(expectedBase64, "base64");

  // Svix signature header can hold space-delimited `v1,<base64>` entries during key rotation.
  const candidates = svixSignature
    .trim()
    .split(/\s+/)
    .map((part) => {
      const [version, sig] = part.split(",");
      return version === "v1" && sig ? sig : null;
    })
    .filter((v): v is string => Boolean(v));

  return candidates.some((candidate) => {
    const candidateBuf = Buffer.from(candidate, "base64");
    return candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf);
  });
}
