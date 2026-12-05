import { z } from "zod";

/** Phone: digits, spaces, +, -, parentheses; 6–20 digits. */
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-()]{6,25}$/, "Invalid phone number");

export const participantSchema = z.object({
  fullName: z.string().trim().min(1).max(255),
  participantType: z.enum(["adult", "child"]),
  identityNumber: z.string().trim().max(100).optional().nullable(), // B-07: optional at checkout
  specialRequests: z.string().trim().max(2000).optional().nullable(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(255),
  email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(255)),
  phone,
});

export const MAX_PAX_PER_BOOKING = 50;

/** Client-facing booking payload. Prices are deliberately absent (BR-3). */
export const bookingRequestSchema = z
  .object({
    scheduleId: z.uuid(),
    adultCount: z.number().int().min(1).max(MAX_PAX_PER_BOOKING),
    childCount: z.number().int().min(0).max(MAX_PAX_PER_BOOKING),
    contact: contactSchema,
    participants: z.array(participantSchema).min(1).max(MAX_PAX_PER_BOOKING * 2),
    paymentMethod: z.enum(["doku", "bank_transfer_manual"]),
    paymentPlan: z.enum(["full", "dp", "b2b_credit"]).default("full"),
    agencyBookingRef: z.string().trim().max(100).optional().nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const adults = v.participants.filter((p) => p.participantType === "adult").length;
    const children = v.participants.length - adults;
    if (adults !== v.adultCount || children !== v.childCount) {
      ctx.addIssue({
        code: "custom",
        path: ["participants"],
        message: "Participant list must match adultCount and childCount",
      });
    }
    if (v.adultCount + v.childCount > MAX_PAX_PER_BOOKING) {
      ctx.addIssue({ code: "custom", path: ["childCount"], message: `Max ${MAX_PAX_PER_BOOKING} participants` });
    }
  });

export type BookingRequest = z.infer<typeof bookingRequestSchema>;
