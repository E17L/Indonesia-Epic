import { z } from "zod";

const isoDateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date");

const isoTimestampDate = z
  .union([z.string().trim().min(1), z.date()])
  .transform((val, ctx) => {
    const parsed = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({ code: "custom", message: "Invalid ISO timestamp" });
      return z.NEVER;
    }
    return parsed;
  });

const discountPercent = z
  .number()
  .min(0)
  .max(100)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "At most 2 decimal places");

export const createScheduleInputSchema = z
  .object({
    wpPackageId: z.string().trim().min(1).max(100),
    packageSlug: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^[a-z0-9-]+$/i, "Invalid package slug")
      .optional(),
    departureDate: isoDateString,
    returnDate: isoDateString,
    bookingCutoffAt: isoTimestampDate,
    capacity: z.number().int().min(1).max(5000),
    publicPriceAdult: z.number().int().min(0).max(1_000_000_000),
    publicPriceChild: z.number().int().min(0).max(1_000_000_000),
    currency: z.string().trim().toUpperCase().min(3).max(10).default("IDR"),
    status: z.enum(["active", "inactive"]).default("active"),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.returnDate < v.departureDate) {
      ctx.addIssue({
        code: "custom",
        path: ["returnDate"],
        message: "returnDate must be on or after departureDate",
      });
    }
  });

export type CreateScheduleInput = z.input<typeof createScheduleInputSchema>;

export const updateScheduleInputSchema = z
  .object({
    departureDate: isoDateString.optional(),
    returnDate: isoDateString.optional(),
    bookingCutoffAt: isoTimestampDate.optional(),
    capacity: z.number().int().min(1).max(5000).optional(),
    publicPriceAdult: z.number().int().min(0).max(1_000_000_000).optional(),
    publicPriceChild: z.number().int().min(0).max(1_000_000_000).optional(),
    status: z.enum(["active", "inactive"]).optional(),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasMutation =
      v.departureDate !== undefined ||
      v.returnDate !== undefined ||
      v.bookingCutoffAt !== undefined ||
      v.capacity !== undefined ||
      v.publicPriceAdult !== undefined ||
      v.publicPriceChild !== undefined ||
      v.status !== undefined;
    if (!hasMutation) {
      ctx.addIssue({ code: "custom", message: "At least one schedule field must be provided" });
    }
  });

export type UpdateScheduleInput = z.input<typeof updateScheduleInputSchema>;

export const createPartnerTierInputSchema = z
  .object({
    name: z.string().trim().min(1).max(50),
    defaultDiscountPercent: discountPercent,
    description: z.string().trim().max(1000).optional().nullable(),
    isActive: z.boolean().default(true),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type CreatePartnerTierInput = z.input<typeof createPartnerTierInputSchema>;

export const updatePartnerTierInputSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    defaultDiscountPercent: discountPercent.optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    isActive: z.boolean().optional(),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasMutation =
      v.name !== undefined ||
      v.defaultDiscountPercent !== undefined ||
      v.description !== undefined ||
      v.isActive !== undefined;
    if (!hasMutation) {
      ctx.addIssue({ code: "custom", message: "At least one partner tier field must be provided" });
    }
  });

export type UpdatePartnerTierInput = z.input<typeof updatePartnerTierInputSchema>;
