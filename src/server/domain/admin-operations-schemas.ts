import { z } from "zod";
import { BOOKING_STATUSES, type BookingStatus } from "@/server/db/schema";

export const ADMIN_BOOKING_STATUS_OPTIONS = BOOKING_STATUSES;
export type AdminBookingStatus = BookingStatus;

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date");

export const adminBookingFiltersSchema = z
  .object({
    channel: z
      .enum(["all", "b2c", "b2c_guest", "b2c_registered", "b2b_partner"])
      .default("all"),
    status: z.enum(["all", ...BOOKING_STATUSES]).default("all"),
    agencyId: z.uuid().optional(),
    departureFrom: isoDate.optional(),
    departureTo: isoDate.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type AdminBookingFiltersInput = z.input<typeof adminBookingFiltersSchema>;

export const adminCancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export type AdminCancelBookingInput = z.input<typeof adminCancelBookingSchema>;

export const adminRecordRefundSchema = z
  .object({
    paymentId: z.uuid(),
    /** Optional pending refund row ID (e.g. auto-queued late-payment refund) to mark processed. */
    refundId: z.uuid().optional(),
    amount: z.number().int().positive(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export type AdminRecordRefundInput = z.input<typeof adminRecordRefundSchema>;

export const adminAuditLogFiltersSchema = z
  .object({
    entityType: z.string().trim().max(50).optional(),
    actionSearch: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

export type AdminAuditLogFiltersInput = z.input<typeof adminAuditLogFiltersSchema>;
