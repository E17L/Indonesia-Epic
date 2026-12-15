import { z } from "zod";
import {
  contactSchema,
  MAX_PAX_PER_BOOKING,
  participantSchema,
} from "@/server/domain/booking-schemas";

const phoneField = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-()]{6,25}$/, "Invalid phone number");

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .pipe(z.string().max(255));

export const partnerRegistrationInputSchema = z
  .object({
    companyName: z.string().trim().min(2).max(255),
    legalBusinessName: z.string().trim().max(255).optional().nullable(),
    taxIdNpwp: z.string().trim().max(50).optional().nullable(),
    businessLicenseNumber: z.string().trim().max(100).optional().nullable(),
    contactEmail: emailField,
    contactPhone: phoneField,
    address: z.string().trim().max(1000).optional().nullable(),
    adminFullName: z.string().trim().min(2).max(255),
    adminEmail: emailField,
    adminPhone: phoneField.optional().nullable(),
    password: z.string().min(8).max(256),
    turnstileToken: z.string().trim().max(4096).optional().nullable(),
  })
  .strict();

export type PartnerRegistrationInput = z.input<typeof partnerRegistrationInputSchema>;

export const adminReviewPartnerInputSchema = z
  .object({
    status: z.enum(["approved", "rejected", "suspended"]),
    tierId: z.uuid().optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export type AdminReviewPartnerInput = z.input<typeof adminReviewPartnerInputSchema>;

export const invitePartnerStaffSchema = z
  .object({
    email: emailField,
    role: z.enum(["agency_admin", "agency_agent"]).default("agency_agent"),
  })
  .strict();

export type InvitePartnerStaffInput = z.input<typeof invitePartnerStaffSchema>;

export const acceptPartnerInviteSchema = z
  .object({
    token: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{32,128}$/, "Invalid invitation token"),
    fullName: z.string().trim().min(2).max(255),
    phone: phoneField.optional().nullable(),
    password: z.string().min(8).max(256),
  })
  .strict();

export type AcceptPartnerInviteInput = z.input<typeof acceptPartnerInviteSchema>;

export const updatePartnerStaffStatusSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type UpdatePartnerStaffStatusInput = z.input<typeof updatePartnerStaffStatusSchema>;

/**
 * Strict B2B booking payload (`FR-11`, `DECISIONS.md` B-02).
 * Rejects any client-supplied price or `partnerAgencyId` fields (`ADR-02`, `BR-3`).
 */
export const partnerBookingInputSchema = z
  .object({
    scheduleId: z.uuid(),
    adultCount: z.number().int().min(1).max(MAX_PAX_PER_BOOKING),
    childCount: z.number().int().min(0).max(MAX_PAX_PER_BOOKING).default(0),
    /** End-traveler lead contact (`B-09`: used for manifest only; emails never go here). */
    contact: contactSchema,
    participants: z.array(participantSchema).min(1).max(MAX_PAX_PER_BOOKING * 2),
    paymentMethod: z.enum(["doku", "bank_transfer_manual"]),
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

export type PartnerBookingInput = z.input<typeof partnerBookingInputSchema>;

export const submitPartnerBankTransferReferenceSchema = z
  .object({
    bankReference: z.string().trim().min(3).max(120),
    payerBankName: z.string().trim().max(100).optional().nullable(),
    transferNote: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type SubmitPartnerBankTransferReferenceInput = z.input<
  typeof submitPartnerBankTransferReferenceSchema
>;

export const verifyAdminManualPaymentSchema = z
  .object({
    bankReference: z.string().trim().max(120).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type VerifyAdminManualPaymentInput = z.input<typeof verifyAdminManualPaymentSchema>;
