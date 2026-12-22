import "server-only";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from "@/i18n/routing";
import type { SessionUser } from "@/server/auth/types";
import type { CmsImage } from "@/server/cms/types";
import { getPublishedPackageBySlug, verifyPackagePublished } from "@/server/cms/wordpress-client";
import { bookingPolicyFromEnv } from "@/server/config/booking-policy";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { bookings, payments, tourSchedules } from "@/server/db/schema";
import { rowsOf, type Db } from "@/server/db/types";
import {
  contactSchema,
  MAX_PAX_PER_BOOKING,
  participantSchema,
} from "@/server/domain/booking-schemas";
import { DomainError } from "@/server/domain/errors";
import { createDokuPaymentInvoice } from "@/server/payments/doku-client";
import { assertRateLimit } from "@/server/security/rate-limiter";
import { assertValidTurnstileToken } from "@/server/security/turnstile";
import { getCurrentSessionUser } from "@/server/services/auth-service";
import {
  cancelBooking,
  createBooking,
  type BookingActor,
  type BookingPolicy,
} from "@/server/services/booking-service";
import {
  listPublicSchedules,
  type PublicScheduleDto,
} from "@/server/services/public-schedule-service";

/**
 * Strict B2C checkout schema. Rejects any client-supplied price fields (`BR-3`).
 */
export const b2cCheckoutInputSchema = z
  .object({
    scheduleId: z.uuid(),
    adultCount: z.number().int().min(1).max(MAX_PAX_PER_BOOKING),
    childCount: z.number().int().min(0).max(MAX_PAX_PER_BOOKING).default(0),
    contact: contactSchema,
    participants: z.array(participantSchema).min(1).max(MAX_PAX_PER_BOOKING * 2),
    locale: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
    turnstileToken: z.string().trim().max(4096).optional().nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const adults = v.participants.filter((p) => p.participantType === "adult").length;
    const children = v.participants.length - adults;
    if (adults !== v.adultCount || children !== v.childCount) {
      ctx.addIssue({
        code: "custom",
        path: ["participants"],
        message: "Participant counts must match adultCount and childCount",
      });
    }
    if (v.adultCount + v.childCount > MAX_PAX_PER_BOOKING) {
      ctx.addIssue({
        code: "custom",
        path: ["childCount"],
        message: `Maximum ${MAX_PAX_PER_BOOKING} travelers per booking`,
      });
    }
  });

export type B2cCheckoutInput = z.input<typeof b2cCheckoutInputSchema>;

export interface B2cCheckoutResult {
  bookingId: string;
  bookingReference: string;
  status: "pending_payment";
  totalAmount: number;
  currency: string;
  expiresAt: string;
  invoiceNumber: string;
  paymentUrl: string;
}

export const retryBookingPaymentSchema = z
  .object({
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email())
      .pipe(z.string().max(255))
      .optional(),
    locale: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
  })
  .strict();

function buildCallbackReturnUrl(
  publicOrigin: string,
  locale: AppLocale,
  bookingReference: string,
): string {
  const origin = publicOrigin.replace(/\/$/, "");
  return `${origin}/${locale}/checkout/return?ref=${encodeURIComponent(bookingReference)}`;
}

async function countActivePendingBookingsForEmail(db: Db, email: string): Promise<number> {
  const result = await db.execute(sql`
    SELECT COUNT(*)::int AS cnt
      FROM bookings
     WHERE lower(contact_email) = lower(${email})
       AND status = 'pending_payment'
       AND expires_at > now()
  `);
  return Number(rowsOf<{ cnt: number }>(result)[0]?.cnt ?? 0);
}

/**
 * Inserts a `payments(status='pending')` record BEFORE calling DOKU (`ADR-06`, `R2`),
 * then calls DOKU and stores `payment_url` & `provider_reference`.
 */
async function createAndDispatchDokuAttempt(
  db: Db,
  input: {
    booking: {
      id: string;
      bookingReference: string;
      totalAmount: number;
      currency: string;
      contactName: string;
      contactEmail: string;
      contactPhone: string;
    };
    attemptNumber: number;
    holdMinutes: number;
    callbackReturnUrl: string;
    releaseBookingOnGatewayFailure: boolean;
  },
): Promise<{ invoiceNumber: string; paymentUrl: string }> {
  const invoiceNumber = `PAY-${input.booking.bookingReference}-${input.attemptNumber}`;
  const idempotencyKey = `doku-${input.booking.id}-${input.attemptNumber}`;

  // Step 1 (ADR-06 / R2): Persist pending payment + idempotency key BEFORE network call to DOKU.
  const [paymentRow] = await db
    .insert(payments)
    .values({
      bookingId: input.booking.id,
      paymentType: "full",
      paymentMethod: "doku",
      provider: "DOKU",
      idempotencyKey,
      invoiceNumber,
      amount: input.booking.totalAmount,
      status: "pending",
    })
    .returning({ id: payments.id });

  if (!paymentRow) throw new Error("Failed to insert pending payment record");

  // Step 2: Call DOKU Gateway with the persisted idempotency key.
  let gatewayInvoice;
  try {
    gatewayInvoice = await createDokuPaymentInvoice({
      idempotencyKey,
      invoiceNumber,
      bookingReference: input.booking.bookingReference,
      amount: input.booking.totalAmount,
      currency: input.booking.currency,
      customerName: input.booking.contactName,
      customerEmail: input.booking.contactEmail,
      customerPhone: input.booking.contactPhone,
      callbackReturnUrl: input.callbackReturnUrl,
      holdMinutes: input.holdMinutes,
    });
  } catch (err) {
    await db
      .update(payments)
      .set({ status: "failed" })
      .where(eq(payments.id, paymentRow.id));

    // R4: Release held slots immediately on initial checkout failure so inventory isn't locked for 30m.
    if (input.releaseBookingOnGatewayFailure) {
      await cancelBooking(db, {
        bookingId: input.booking.id,
        actorUserId: null,
        reason: "DOKU invoice creation failed",
      });
    }
    throw err;
  }

  // Step 3: Store DOKU redirect URL and provider reference on the pending payment row.
  await db
    .update(payments)
    .set({
      paymentUrl: gatewayInvoice.paymentUrl,
      providerReference: gatewayInvoice.providerReference,
    })
    .where(eq(payments.id, paymentRow.id));

  return {
    invoiceNumber,
    paymentUrl: gatewayInvoice.paymentUrl,
  };
}

/**
 * Full B2C checkout workflow (`FR-05`, `FR-14`, `FR-15`, `ADR-06`, `ADR-10`, `R2`–`R4`).
 */
export async function initiateB2cCheckout(
  db: Db,
  rawInput: unknown,
  context: {
    actor: SessionUser | null;
    clientIp: string;
    publicOrigin: string;
    policy?: BookingPolicy;
  },
): Promise<B2cCheckoutResult> {
  const input = b2cCheckoutInputSchema.parse(rawInput);
  const env = serverEnv();
  const policy = context.policy ?? bookingPolicyFromEnv();

  await assertRateLimit({
    namespace: "b2c-checkout-ip",
    identifier: context.clientIp,
    limit: env.CHECKOUT_RATE_LIMIT_PER_MINUTE,
    windowSeconds: 60,
  });

  await assertValidTurnstileToken(input.turnstileToken, context.clientIp);

  const openPendingForEmail = await countActivePendingBookingsForEmail(db, input.contact.email);
  if (openPendingForEmail >= env.MAX_PENDING_BOOKINGS_PER_EMAIL) {
    throw new DomainError(
      "TOO_MANY_PENDING_BOOKINGS",
      "You already have unpaid pending reservations. Please complete payment first.",
    );
  }

  const scheduleRows = await db
    .select({
      id: tourSchedules.id,
      wpPackageId: tourSchedules.wpPackageId,
      currency: tourSchedules.currency,
    })
    .from(tourSchedules)
    .where(eq(tourSchedules.id, input.scheduleId));
  const targetSchedule = scheduleRows[0];
  if (!targetSchedule) {
    throw new DomainError("SCHEDULE_NOT_FOUND", "Selected departure schedule was not found");
  }

  const publishedPkg = await verifyPackagePublished(targetSchedule.wpPackageId, input.locale);
  if (!publishedPkg) {
    throw new DomainError(
      "PACKAGE_NOT_PUBLISHED",
      "This tour package is not currently open for booking",
    );
  }

  const bookingActor: BookingActor =
    context.actor && context.actor.isActive && context.actor.role === "customer"
      ? { channel: "b2c_registered", userId: context.actor.id }
      : { channel: "b2c_guest" };

  const created = await createBooking(
    db,
    {
      actor: bookingActor,
      packageTitle: publishedPkg.title,
      request: {
        scheduleId: input.scheduleId,
        adultCount: input.adultCount,
        childCount: input.childCount,
        contact: input.contact,
        participants: input.participants,
        paymentMethod: "doku",
        paymentPlan: "full",
      },
    },
    policy,
  );

  const callbackReturnUrl = buildCallbackReturnUrl(
    context.publicOrigin,
    input.locale,
    created.bookingReference,
  );

  const { invoiceNumber, paymentUrl } = await createAndDispatchDokuAttempt(db, {
    booking: {
      id: created.id,
      bookingReference: created.bookingReference,
      totalAmount: created.totalAmount,
      currency: targetSchedule.currency,
      contactName: input.contact.name,
      contactEmail: input.contact.email,
      contactPhone: input.contact.phone,
    },
    attemptNumber: 1,
    holdMinutes: policy.holdMinutesDoku,
    callbackReturnUrl,
    releaseBookingOnGatewayFailure: true,
  });

  return {
    bookingId: created.id,
    bookingReference: created.bookingReference,
    status: "pending_payment",
    totalAmount: created.totalAmount,
    currency: targetSchedule.currency,
    expiresAt: created.expiresAt!.toISOString(),
    invoiceNumber,
    paymentUrl,
  };
}

const uuidSchema = z.uuid();

/**
 * Idempotently returns an active DOKU payment URL or initiates a fresh payment
 * attempt for an unexpired `pending_payment` B2C booking (`POST /api/bookings/[id]/pay`, `R4`).
 */
export async function retryB2cBookingPayment(
  db: Db,
  rawBookingId: string,
  rawBody: unknown,
  context: {
    actor: SessionUser | null;
    publicOrigin: string;
    policy?: BookingPolicy;
  },
): Promise<{
  bookingReference: string;
  invoiceNumber: string;
  paymentUrl: string;
  expiresAt: string;
}> {
  const bookingId = uuidSchema.parse(rawBookingId);
  const body = retryBookingPaymentSchema.parse(rawBody ?? {});
  const policy = context.policy ?? bookingPolicyFromEnv();

  const rows = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), gt(bookings.expiresAt, sql`now()`)));
  const booking = rows[0];

  if (!booking) {
    const anyRow = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.id, bookingId));
    throw new DomainError(
      anyRow.length ? "BOOKING_NOT_PAYABLE" : "BOOKING_NOT_FOUND",
      anyRow.length ? "Booking hold has expired or is no longer payable" : "Booking not found",
    );
  }

  if (booking.bookingChannel === "b2b_partner" || booking.status !== "pending_payment") {
    throw new DomainError("BOOKING_NOT_PAYABLE", "Booking is not awaiting B2C online payment");
  }

  const isOwnerSession = Boolean(
    context.actor && booking.userId && context.actor.id === booking.userId,
  );
  const isMatchingEmail = Boolean(
    body.contactEmail && body.contactEmail.toLowerCase() === booking.contactEmail.toLowerCase(),
  );
  if (!isOwnerSession && !isMatchingEmail) {
    throw new DomainError("FORBIDDEN", "Provide the booking contact email to resume payment");
  }

  const existingAttempts = await db
    .select()
    .from(payments)
    .where(eq(payments.bookingId, booking.id))
    .orderBy(desc(payments.createdAt));

  const activeWithUrl = existingAttempts.find((p) => p.status === "pending" && p.paymentUrl);
  if (activeWithUrl && activeWithUrl.paymentUrl) {
    return {
      bookingReference: booking.bookingReference,
      invoiceNumber: activeWithUrl.invoiceNumber,
      paymentUrl: activeWithUrl.paymentUrl,
      expiresAt: booking.expiresAt!.toISOString(),
    };
  }

  const nextAttempt = existingAttempts.length + 1;
  const callbackReturnUrl = buildCallbackReturnUrl(
    context.publicOrigin,
    body.locale,
    booking.bookingReference,
  );

  const created = await createAndDispatchDokuAttempt(db, {
    booking: {
      id: booking.id,
      bookingReference: booking.bookingReference,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      contactName: booking.contactName,
      contactEmail: booking.contactEmail,
      contactPhone: booking.contactPhone,
    },
    attemptNumber: nextAttempt,
    holdMinutes: policy.holdMinutesDoku,
    callbackReturnUrl,
    releaseBookingOnGatewayFailure: false,
  });

  return {
    bookingReference: booking.bookingReference,
    invoiceNumber: created.invoiceNumber,
    paymentUrl: created.paymentUrl,
    expiresAt: booking.expiresAt!.toISOString(),
  };
}

export interface CheckoutPageContextDto {
  packageId: string;
  packageSlug: string;
  packageTitle: string;
  destinationName: string;
  heroImage: CmsImage;
  durationDays: number;
  durationNights: number;
  schedule: PublicScheduleDto;
  prefilledContact: { name: string; email: string } | null;
}

/** Loads package + schedule summary for `/[locale]/checkout`. */
export async function getB2cCheckoutPageData(
  locale: AppLocale,
  packageSlug: string | null,
  scheduleId: string | null,
): Promise<CheckoutPageContextDto | null> {
  if (!packageSlug || !scheduleId) return null;
  const pkg = await getPublishedPackageBySlug(packageSlug, locale);
  if (!pkg || !process.env.DATABASE_URL) return null;

  const [schedules, sessionUser] = await Promise.all([
    listPublicSchedules(getDb(), { wpPackageId: pkg.id }),
    getCurrentSessionUser(),
  ]);
  const schedule = schedules.find((s) => s.id === scheduleId);
  if (!schedule || schedule.isFull) return null;

  return {
    packageId: pkg.id,
    packageSlug: pkg.slug,
    packageTitle: pkg.title,
    destinationName: pkg.destinationName,
    heroImage: pkg.heroImage,
    durationDays: pkg.durationDays,
    durationNights: pkg.durationNights,
    schedule,
    prefilledContact:
      sessionUser && sessionUser.role === "customer"
        ? { name: sessionUser.fullName, email: sessionUser.email }
        : null,
  };
}

export async function initiateB2cCheckoutForCurrentRequest(
  rawInput: unknown,
  context: { clientIp: string; publicOrigin: string },
): Promise<B2cCheckoutResult> {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  const actor = await getCurrentSessionUser();
  return initiateB2cCheckout(getDb(), rawInput, {
    actor,
    clientIp: context.clientIp,
    publicOrigin: context.publicOrigin,
  });
}

export async function retryB2cBookingPaymentForCurrentRequest(
  rawBookingId: string,
  rawBody: unknown,
  context: { publicOrigin: string },
) {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  const actor = await getCurrentSessionUser();
  return retryB2cBookingPayment(getDb(), rawBookingId, rawBody, {
    actor,
    publicOrigin: context.publicOrigin,
  });
}
