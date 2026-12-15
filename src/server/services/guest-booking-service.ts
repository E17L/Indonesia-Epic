import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "@/i18n/routing";
import type { SessionUser } from "@/server/auth/types";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  auditLogs,
  bookingAccessTokens,
  bookingParticipants,
  bookings,
  CAPACITY_HOLDING_STATUSES,
  payments,
  tourSchedules,
  type BookingStatus,
} from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { BOOKING_REFERENCE_PATTERN } from "@/server/domain/booking-reference";
import { DomainError } from "@/server/domain/errors";
import {
  formatCommercialInvoiceNumber,
  formatPaymentReceiptNumber,
} from "@/server/pdf/document-dtos";
import {
  hashMagicLinkToken,
  isPlausibleMagicLinkToken,
} from "@/server/security/magic-link";
import { assertRateLimit } from "@/server/security/rate-limiter";
import { assertValidTurnstileToken } from "@/server/security/turnstile";
import { getCurrentSessionUser } from "@/server/services/auth-service";
import {
  enqueueBookingEmail,
  processPendingEmailOutbox,
} from "@/server/services/email-outbox-service";

export interface CustomerParticipantDto {
  id: string;
  fullName: string;
  participantType: "adult" | "child";
  identityNumber: string | null;
  specialRequests: string | null;
}

/**
 * Strictly B2C-scoped booking detail projection (`FR-06`, `FR-07`, `NFR 4.2`).
 * Never exposes B2B agency/tier/override columns.
 */
export interface CustomerBookingDetailDto {
  id: string;
  bookingReference: string;
  bookingChannel: "b2c_guest" | "b2c_registered";
  status: BookingStatus;
  packageSlug: string;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  bookingCutoffAt: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  adultCount: number;
  childCount: number;
  unitPriceAdult: number;
  unitPriceChild: number;
  totalAmount: number;
  currency: string;
  expiresAt: string | null;
  createdAt: string;
  canEditParticipants: boolean;
  canRetryPayment: boolean;
  latestPaymentStatus: string | null;
  hasPaidPayment: boolean;
  invoiceDocumentNumber: string;
  receiptDocumentNumber: string | null;
  participants: CustomerParticipantDto[];
}

export const GENERIC_LOOKUP_MESSAGE =
  "If a matching reservation was found, a secure access link has been sent to your email address.";

export const guestBookingLookupSchema = z
  .object({
    bookingReference: z
      .string()
      .trim()
      .toUpperCase()
      .regex(BOOKING_REFERENCE_PATTERN, "Invalid booking reference format"),
    email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(255)),
    locale: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
    turnstileToken: z.string().trim().max(4096).optional().nullable(),
  })
  .strict();

export const updateParticipantsInputSchema = z
  .object({
    accessToken: z.string().trim().max(256).optional().nullable(),
    participants: z
      .array(
        z
          .object({
            id: z.uuid(),
            fullName: z.string().trim().min(1).max(255),
            identityNumber: z.string().trim().max(100).optional().nullable(),
            specialRequests: z.string().trim().max(2000).optional().nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export async function assembleCustomerBookingDetail(
  db: Db,
  bookingRow: typeof bookings.$inferSelect,
  scheduleRow: {
    packageSlug: string;
    departureDate: string;
    returnDate: string;
    bookingCutoffAt: Date;
  },
): Promise<CustomerBookingDetailDto> {
  const [participantRows, paymentRows] = await Promise.all([
    db
      .select()
      .from(bookingParticipants)
      .where(eq(bookingParticipants.bookingId, bookingRow.id))
      .orderBy(asc(bookingParticipants.createdAt)),
    db
      .select({
        id: payments.id,
        status: payments.status,
        paidAt: payments.paidAt,
        updatedAt: payments.updatedAt,
      })
      .from(payments)
      .where(eq(payments.bookingId, bookingRow.id))
      .orderBy(desc(payments.createdAt)),
  ]);

  const paidPayment = paymentRows.find((p) => p.status === "paid") ?? null;
  const nowMs = Date.now();
  const isActiveHoldingStatus = (CAPACITY_HOLDING_STATUSES as readonly string[]).includes(
    bookingRow.status,
  );
  const canEditParticipants =
    isActiveHoldingStatus && scheduleRow.bookingCutoffAt.getTime() > nowMs;
  const canRetryPayment =
    bookingRow.status === "pending_payment" &&
    bookingRow.expiresAt !== null &&
    bookingRow.expiresAt.getTime() > nowMs;

  return {
    id: bookingRow.id,
    bookingReference: bookingRow.bookingReference,
    bookingChannel: bookingRow.bookingChannel as "b2c_guest" | "b2c_registered",
    status: bookingRow.status,
    packageSlug: scheduleRow.packageSlug,
    packageTitle: bookingRow.packageTitleSnapshot,
    departureDate: scheduleRow.departureDate,
    returnDate: scheduleRow.returnDate,
    bookingCutoffAt: scheduleRow.bookingCutoffAt.toISOString(),
    contactName: bookingRow.contactName,
    contactEmail: bookingRow.contactEmail,
    contactPhone: bookingRow.contactPhone,
    adultCount: bookingRow.adultCount,
    childCount: bookingRow.childCount,
    unitPriceAdult: bookingRow.unitAppliedPriceAdult,
    unitPriceChild: bookingRow.unitAppliedPriceChild,
    totalAmount: bookingRow.totalAmount,
    currency: bookingRow.currency,
    expiresAt: bookingRow.expiresAt ? bookingRow.expiresAt.toISOString() : null,
    createdAt: bookingRow.createdAt.toISOString(),
    canEditParticipants,
    canRetryPayment,
    latestPaymentStatus: (paidPayment ?? paymentRows[0])?.status ?? null,
    hasPaidPayment: Boolean(paidPayment),
    invoiceDocumentNumber: formatCommercialInvoiceNumber(
      bookingRow.bookingReference,
      bookingRow.id,
      bookingRow.createdAt,
    ),
    receiptDocumentNumber: paidPayment
      ? formatPaymentReceiptNumber(
          bookingRow.bookingReference,
          paidPayment.id,
          paidPayment.paidAt ?? paidPayment.updatedAt,
        )
      : null,
    participants: participantRows.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      participantType: p.participantType,
      identityNumber: p.identityNumber,
      specialRequests: p.specialRequests,
    })),
  };
}

/**
 * Resolves a B2C booking via SHA-256 hashed magic-link token (`FR-06`, `DECISIONS.md` A2).
 * Reusable until `expires_at`; updates `used_at` on each valid access.
 */
export async function getBookingDetailByMagicToken(
  db: Db,
  rawToken: string | null | undefined,
): Promise<CustomerBookingDetailDto> {
  if (!isPlausibleMagicLinkToken(rawToken)) {
    throw new DomainError(
      "INVALID_OR_EXPIRED_MAGIC_LINK",
      "This booking access link is invalid or has expired",
    );
  }

  const tokenHash = hashMagicLinkToken(rawToken.trim());
  const rows = await db
    .select({
      tokenId: bookingAccessTokens.id,
      booking: bookings,
      packageSlug: tourSchedules.packageSlug,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookingCutoffAt: tourSchedules.bookingCutoffAt,
    })
    .from(bookingAccessTokens)
    .innerJoin(bookings, eq(bookings.id, bookingAccessTokens.bookingId))
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(
      and(
        eq(bookingAccessTokens.tokenHash, tokenHash),
        gt(bookingAccessTokens.expiresAt, sql`now()`),
        inArray(bookings.bookingChannel, ["b2c_guest", "b2c_registered"]),
      ),
    );

  const match = rows[0];
  if (!match) {
    throw new DomainError(
      "INVALID_OR_EXPIRED_MAGIC_LINK",
      "This booking access link is invalid or has expired",
    );
  }

  await db
    .update(bookingAccessTokens)
    .set({ usedAt: sql`now()` })
    .where(eq(bookingAccessTokens.id, match.tokenId));

  return assembleCustomerBookingDetail(db, match.booking, {
    packageSlug: match.packageSlug,
    departureDate: match.departureDate,
    returnDate: match.returnDate,
    bookingCutoffAt: match.bookingCutoffAt,
  });
}

/**
 * Rate-limited, Turnstile-protected, non-enumerating manual booking lookup (`POST /api/bookings/lookup`, `FR-06`).
 * Always returns the same `200` envelope whether or not a matching B2C booking exists.
 */
export async function requestGuestBookingMagicLink(
  db: Db,
  rawInput: unknown,
  context: { clientIp: string; publicOrigin: string },
): Promise<{ accepted: true; message: string }> {
  const input = guestBookingLookupSchema.parse(rawInput);
  const env = serverEnv();

  await assertRateLimit({
    namespace: "booking-lookup-ip",
    identifier: context.clientIp,
    limit: env.LOOKUP_RATE_LIMIT_PER_MINUTE,
    windowSeconds: 60,
  });

  await assertRateLimit({
    namespace: "booking-lookup-email",
    identifier: input.email,
    limit: Math.max(2, env.LOOKUP_RATE_LIMIT_PER_MINUTE),
    windowSeconds: 60,
  });

  await assertValidTurnstileToken(input.turnstileToken, context.clientIp);

  const matches = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(
      and(
        eq(bookings.bookingReference, input.bookingReference),
        sql`lower(${bookings.contactEmail}) = lower(${input.email})`,
        inArray(bookings.bookingChannel, ["b2c_guest", "b2c_registered"]),
      ),
    );

  const found = matches[0];
  if (!found) {
    // Constant-shape dummy hash + identical response message to prevent enumeration.
    hashMagicLinkToken(`${input.bookingReference}:${input.email}`);
    return { accepted: true, message: GENERIC_LOOKUP_MESSAGE };
  }

  await enqueueBookingEmail(db, {
    bookingId: found.booking.id,
    partnerAgencyId: null,
    recipientEmail: found.booking.contactEmail,
    templateName: "guest_magic_link",
    locale: input.locale,
    payload: {
      bookingReference: found.booking.bookingReference,
      packageTitle: found.booking.packageTitleSnapshot,
      departureDate: found.departureDate,
      returnDate: found.returnDate,
      adultCount: found.booking.adultCount,
      childCount: found.booking.childCount,
      totalAmount: found.booking.totalAmount,
      currency: found.booking.currency,
      contactName: found.booking.contactName,
      includeGuestMagicLink: true,
      publicOrigin: context.publicOrigin,
    },
  });

  await processPendingEmailOutbox(db);

  return { accepted: true, message: GENERIC_LOOKUP_MESSAGE };
}

const uuidSchema = z.uuid();

/**
 * Updates participant names, KTP/Passport numbers, and special requests before
 * `booking_cutoff_at` (`POST /api/bookings/[id]/participants`, `DECISIONS.md` B-07).
 */
export async function updateB2cBookingParticipants(
  db: Db,
  rawBookingId: string,
  rawInput: unknown,
  actor: SessionUser | null,
): Promise<CustomerBookingDetailDto> {
  const bookingId = uuidSchema.parse(rawBookingId);
  const input = updateParticipantsInputSchema.parse(rawInput);

  await db.transaction(async (tx) => {
    const lockedBookings = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for("update");
    const booking = lockedBookings[0];
    if (!booking || booking.bookingChannel === "b2b_partner") {
      throw new DomainError("BOOKING_NOT_FOUND", "Booking not found");
    }

    const isOwnerSession = Boolean(
      actor &&
        actor.isActive &&
        actor.role === "customer" &&
        booking.userId &&
        booking.userId === actor.id,
    );

    let hasValidMagicToken = false;
    if (!isOwnerSession && isPlausibleMagicLinkToken(input.accessToken)) {
      const tokenHash = hashMagicLinkToken(input.accessToken.trim());
      const tokenRows = await tx
        .select({ id: bookingAccessTokens.id })
        .from(bookingAccessTokens)
        .where(
          and(
            eq(bookingAccessTokens.bookingId, booking.id),
            eq(bookingAccessTokens.tokenHash, tokenHash),
            gt(bookingAccessTokens.expiresAt, sql`now()`),
          ),
        );
      hasValidMagicToken = tokenRows.length > 0;
    }

    if (!isOwnerSession && !hasValidMagicToken) {
      throw new DomainError("FORBIDDEN", "Not authorized to modify this reservation");
    }

    const [schedule] = await tx
      .select({
        bookingCutoffAt: tourSchedules.bookingCutoffAt,
      })
      .from(tourSchedules)
      .where(eq(tourSchedules.id, booking.scheduleId));
    if (!schedule) {
      throw new DomainError("SCHEDULE_NOT_FOUND", "Associated schedule not found");
    }

    if (schedule.bookingCutoffAt.getTime() <= Date.now()) {
      throw new DomainError(
        "BOOKING_CUTOFF_PASSED",
        "Participant details can no longer be updated after the booking cutoff",
      );
    }

    if (
      !(CAPACITY_HOLDING_STATUSES as readonly string[]).includes(booking.status)
    ) {
      throw new DomainError(
        "BOOKING_NOT_EDITABLE",
        "Cancelled or expired bookings cannot be edited",
      );
    }

    const existingParticipants = await tx
      .select()
      .from(bookingParticipants)
      .where(eq(bookingParticipants.bookingId, booking.id));

    if (input.participants.length !== existingParticipants.length) {
      throw new DomainError(
        "VALIDATION_FAILED",
        "Submitted participant count must match reservation manifest",
      );
    }

    const existingIds = new Set(existingParticipants.map((p) => p.id));
    const submittedIds = new Set(input.participants.map((p) => p.id));
    if (
      submittedIds.size !== existingIds.size ||
      [...submittedIds].some((id) => !existingIds.has(id))
    ) {
      throw new DomainError(
        "VALIDATION_FAILED",
        "Participant IDs do not match reservation manifest",
      );
    }

    for (const item of input.participants) {
      await tx
        .update(bookingParticipants)
        .set({
          fullName: item.fullName,
          identityNumber: item.identityNumber?.trim() || null,
          specialRequests: item.specialRequests?.trim() || null,
        })
        .where(
          and(
            eq(bookingParticipants.id, item.id),
            eq(bookingParticipants.bookingId, booking.id),
          ),
        );
    }

    await tx.insert(auditLogs).values({
      actorUserId: isOwnerSession ? actor!.id : null,
      action: "booking.participants_updated",
      entityType: "booking",
      entityId: booking.id,
      beforeData: { count: existingParticipants.length },
      afterData: { updatedVia: isOwnerSession ? "customer_session" : "magic_link" },
      reason: "Pre-cutoff traveler details updated",
    });
  });

  const [refreshed] = await db
    .select({
      booking: bookings,
      packageSlug: tourSchedules.packageSlug,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookingCutoffAt: tourSchedules.bookingCutoffAt,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(eq(bookings.id, bookingId));

  return assembleCustomerBookingDetail(db, refreshed!.booking, {
    packageSlug: refreshed!.packageSlug,
    departureDate: refreshed!.departureDate,
    returnDate: refreshed!.returnDate,
    bookingCutoffAt: refreshed!.bookingCutoffAt,
  });
}

/* Request-scoped wrappers for Server Components & Route Handlers */

export async function getBookingDetailByMagicTokenForCurrentRequest(
  rawToken: string,
): Promise<CustomerBookingDetailDto | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    return await getBookingDetailByMagicToken(getDb(), rawToken);
  } catch (err) {
    if (err instanceof DomainError && err.code === "INVALID_OR_EXPIRED_MAGIC_LINK") {
      return null;
    }
    throw err;
  }
}

export async function requestGuestBookingMagicLinkForCurrentRequest(
  rawInput: unknown,
  context: { clientIp: string; publicOrigin: string },
) {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return requestGuestBookingMagicLink(getDb(), rawInput, context);
}

export async function updateB2cBookingParticipantsForCurrentRequest(
  rawBookingId: string,
  rawInput: unknown,
): Promise<CustomerBookingDetailDto> {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  const actor = await getCurrentSessionUser();
  return updateB2cBookingParticipants(getDb(), rawBookingId, rawInput, actor);
}
