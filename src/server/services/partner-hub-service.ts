import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { assertPartnerStaff } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { listPublishedPackages, verifyPackagePublished } from "@/server/cms/wordpress-client";
import { bookingPolicyFromEnv } from "@/server/config/booking-policy";
import { serverEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import {
  agencyInvitations,
  auditLogs,
  bookingParticipants,
  bookings,
  partnerAgencies,
  partnerTiers,
  payments,
  schedulePartnerPrices,
  tourSchedules,
  users,
  type BookingStatus,
  type PriceSource,
} from "@/server/db/schema";
import { pgErrorInfo, type Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import {
  acceptPartnerInviteSchema,
  invitePartnerStaffSchema,
  partnerBookingInputSchema,
  partnerRegistrationInputSchema,
  submitPartnerBankTransferReferenceSchema,
  updatePartnerStaffStatusSchema,
} from "@/server/domain/partner-schemas";
import { resolveB2bUnitPrices } from "@/server/domain/pricing";
import { createDokuPaymentInvoice } from "@/server/payments/doku-client";
import {
  formatCommercialInvoiceNumber,
  formatPaymentReceiptNumber,
  type BankSettlementInstructionsDto,
} from "@/server/pdf/document-dtos";
import { hashMagicLinkToken } from "@/server/security/magic-link";
import { assertRateLimit } from "@/server/security/rate-limiter";
import { assertValidTurnstileToken } from "@/server/security/turnstile";
import { createAuthIdentity, getCurrentSessionUser } from "@/server/services/auth-service";
import {
  cancelBooking,
  createBooking,
  type BookingPolicy,
} from "@/server/services/booking-service";
import {
  enqueueTransactionalEmail,
  processPendingEmailOutbox,
} from "@/server/services/email-outbox-service";

const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const uuidSchema = z.uuid();

function generateAgencyCode(): string {
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `AGN-${suffix}`;
}

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export interface VerifiedPartnerTenant {
  staff: typeof users.$inferSelect;
  agency: typeof partnerAgencies.$inferSelect;
  tier: typeof partnerTiers.$inferSelect;
}

/**
 * Core Multi-Tenant Authorization Guard (`ADR-02`, `BR-4`).
 * - Always derives `partner_agency_id` from the verified server session & database row.
 * - Immediately blocks deactivated sub-users (`is_active = false`), `pending_approval`, and `rejected` agencies.
 * - Blocks `suspended` agencies when `requireApprovedForMutation === true`, while permitting read access otherwise.
 */
export async function resolveVerifiedPartnerTenant(
  db: Db,
  actor: SessionUser | null | undefined,
  opts: { requireApprovedForMutation: boolean; requireAgencyAdmin?: boolean },
): Promise<VerifiedPartnerTenant> {
  const sessionStaff = assertPartnerStaff(actor);

  const rows = await db
    .select({
      staff: users,
      agency: partnerAgencies,
      tier: partnerTiers,
    })
    .from(users)
    .innerJoin(partnerAgencies, eq(partnerAgencies.id, users.partnerAgencyId))
    .innerJoin(partnerTiers, eq(partnerTiers.id, partnerAgencies.tierId))
    .where(
      and(
        eq(users.id, sessionStaff.id),
        eq(partnerAgencies.id, sessionStaff.partnerAgencyId),
      ),
    );

  const match = rows[0];
  if (!match || !match.staff.isActive) {
    throw new DomainError("FORBIDDEN", "Partner staff account is inactive or unavailable");
  }

  if (opts.requireAgencyAdmin && match.staff.role !== "agency_admin") {
    throw new DomainError("FORBIDDEN", "Only agency administrators may manage team members");
  }

  if (match.agency.status === "pending_approval" || match.agency.status === "rejected") {
    throw new DomainError(
      "AGENCY_NOT_APPROVED",
      "Partner agency registration is not approved for portal access",
    );
  }

  if (match.agency.status === "suspended" && opts.requireApprovedForMutation) {
    throw new DomainError(
      "AGENCY_SUSPENDED",
      "Partner agency is currently suspended from creating new bookings or invitations",
    );
  }

  return match;
}

/* ------------------------------------------------------------------ */
/* 1. Public Partner Onboarding Registration (FR-08)                   */
/* ------------------------------------------------------------------ */
export async function registerPartnerAgency(
  db: Db,
  rawInput: unknown,
  context: { clientIp: string },
): Promise<{ agencyId: string; agencyCode: string; status: "pending_approval" }> {
  const input = partnerRegistrationInputSchema.parse(rawInput);

  await assertRateLimit({
    namespace: "partner-register-ip",
    identifier: context.clientIp,
    limit: 5,
    windowSeconds: 300,
  });
  await assertValidTurnstileToken(input.turnstileToken, context.clientIp);

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${input.adminEmail})`);
  if (existingUser.length > 0) {
    throw new DomainError(
      "EMAIL_ALREADY_REGISTERED",
      "An account with this administrator email already exists",
    );
  }

  const defaultTiers = await db
    .select()
    .from(partnerTiers)
    .where(eq(partnerTiers.isActive, true))
    .orderBy(asc(partnerTiers.defaultDiscountPercent))
    .limit(1);
  const initialTier = defaultTiers[0];
  if (!initialTier) {
    throw new DomainError("TIER_NOT_FOUND", "No active partner tier is configured");
  }

  const identity = await createAuthIdentity({
    email: input.adminEmail,
    password: input.password,
    fullName: input.adminFullName,
  });

  const created = await db.transaction(async (tx) => {
    const agencyCode = generateAgencyCode();
    const [agency] = await tx
      .insert(partnerAgencies)
      .values({
        agencyCode,
        companyName: input.companyName,
        legalBusinessName: input.legalBusinessName?.trim() || null,
        taxIdNpwp: input.taxIdNpwp?.trim() || null,
        businessLicenseNumber: input.businessLicenseNumber?.trim() || null,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address?.trim() || null,
        tierId: initialTier.id,
        status: "pending_approval",
      })
      .returning();
    if (!agency) throw new Error("Failed to insert partner agency");

    await tx.insert(users).values({
      id: identity.authUserId,
      email: input.adminEmail,
      fullName: input.adminFullName,
      phone: input.adminPhone?.trim() || input.contactPhone,
      role: "agency_admin",
      partnerAgencyId: agency.id,
      isActive: true,
      emailVerifiedAt: identity.emailConfirmedAt ? new Date(identity.emailConfirmedAt) : new Date(),
    });

    await tx.insert(auditLogs).values({
      actorUserId: identity.authUserId,
      action: "partner_agency.registered",
      entityType: "partner_agency",
      entityId: agency.id,
      beforeData: null,
      afterData: { agencyCode: agency.agencyCode, companyName: agency.companyName },
      reason: "Partner self-service onboarding application",
    });

    await enqueueTransactionalEmail(tx, {
      bookingId: null,
      partnerAgencyId: agency.id,
      recipientEmail: agency.contactEmail,
      templateName: "partner_application_received",
      payload: {
        companyName: agency.companyName,
        agencyCode: agency.agencyCode,
      },
    });

    return agency;
  });

  await processPendingEmailOutbox(db);

  return {
    agencyId: created.id,
    agencyCode: created.agencyCode,
    status: "pending_approval",
  };
}

/* ------------------------------------------------------------------ */
/* 2. Agency Sub-User Invitations & Management (FR-10)                 */
/* ------------------------------------------------------------------ */
export interface PartnerStaffMemberDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: "agency_admin" | "agency_agent";
  isActive: boolean;
  createdAt: string;
}

export interface PartnerOpenInvitationDto {
  id: string;
  email: string;
  role: "agency_admin" | "agency_agent";
  expiresAt: string;
  createdAt: string;
}

export async function listPartnerTeam(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{
  staff: PartnerStaffMemberDto[];
  invitations: PartnerOpenInvitationDto[];
  canMutate: boolean;
}> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
    requireAgencyAdmin: true,
  });

  const [staffRows, inviteRows] = await Promise.all([
    db
      .select()
      .from(users)
      .where(eq(users.partnerAgencyId, ctx.agency.id))
      .orderBy(asc(users.createdAt)),
    db
      .select()
      .from(agencyInvitations)
      .where(
        and(
          eq(agencyInvitations.partnerAgencyId, ctx.agency.id),
          isNull(agencyInvitations.acceptedAt),
          isNull(agencyInvitations.revokedAt),
          gt(agencyInvitations.expiresAt, sql`now()`),
        ),
      )
      .orderBy(desc(agencyInvitations.createdAt)),
  ]);

  return {
    staff: staffRows.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      role: u.role as "agency_admin" | "agency_agent",
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
    })),
    invitations: inviteRows.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role as "agency_admin" | "agency_agent",
      expiresAt: i.expiresAt.toISOString(),
      createdAt: i.createdAt.toISOString(),
    })),
    canMutate: ctx.agency.status === "approved",
  };
}

export async function invitePartnerStaffMember(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInput: unknown,
  context: { partnerOrigin: string },
): Promise<PartnerOpenInvitationDto> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: true,
    requireAgencyAdmin: true,
  });
  const input = invitePartnerStaffSchema.parse(rawInput);

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${input.email})`);
  if (existingUser.length > 0) {
    throw new DomainError("EMAIL_ALREADY_REGISTERED", "A user with this email already exists");
  }

  let createdInvite: typeof agencyInvitations.$inferSelect;
  try {
    createdInvite = await db.transaction(async (tx) => {
      // Placeholder hash rotated at email dispatch time so raw token never touches DB.
      const placeholderHash = hashMagicLinkToken(`pending:${randomUUID()}`);
      const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

      const [inv] = await tx
        .insert(agencyInvitations)
        .values({
          partnerAgencyId: ctx.agency.id,
          email: input.email,
          role: input.role,
          tokenHash: placeholderHash,
          invitedBy: ctx.staff.id,
          expiresAt,
        })
        .returning();
      if (!inv) throw new Error("Failed to insert agency invitation");

      await tx.insert(auditLogs).values({
        actorUserId: ctx.staff.id,
        action: "partner_staff.invited",
        entityType: "agency_invitation",
        entityId: inv.id,
        beforeData: null,
        afterData: { email: inv.email, role: inv.role, partnerAgencyId: ctx.agency.id },
        reason: "Agency admin invited sub-user",
      });

      await enqueueTransactionalEmail(tx, {
        bookingId: null,
        partnerAgencyId: ctx.agency.id,
        recipientEmail: inv.email,
        templateName: "partner_staff_invitation",
        payload: {
          companyName: ctx.agency.companyName,
          agencyCode: ctx.agency.agencyCode,
          invitationId: inv.id,
          inviterName: ctx.staff.fullName,
          invitedRole: input.role,
          partnerOrigin: context.partnerOrigin,
        },
      });

      return inv;
    });
  } catch (err) {
    if (pgErrorInfo(err).code === "23505") {
      throw new DomainError(
        "DUPLICATE_INVITATION",
        "An active invitation already exists for this email address",
      );
    }
    throw err;
  }

  await processPendingEmailOutbox(db);

  return {
    id: createdInvite.id,
    email: createdInvite.email,
    role: createdInvite.role as "agency_admin" | "agency_agent",
    expiresAt: createdInvite.expiresAt.toISOString(),
    createdAt: createdInvite.createdAt.toISOString(),
  };
}

export async function revokePartnerStaffInvitation(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInvitationId: string,
): Promise<{ revoked: true }> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: true,
    requireAgencyAdmin: true,
  });
  const invitationId = uuidSchema.parse(rawInvitationId);

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(agencyInvitations)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(agencyInvitations.id, invitationId),
          eq(agencyInvitations.partnerAgencyId, ctx.agency.id),
          isNull(agencyInvitations.acceptedAt),
          isNull(agencyInvitations.revokedAt),
        ),
      )
      .returning({ id: agencyInvitations.id, email: agencyInvitations.email });

    const row = updated[0];
    if (!row) {
      throw new DomainError("INVITATION_NOT_FOUND", "Invitation not found");
    }

    await tx.insert(auditLogs).values({
      actorUserId: ctx.staff.id,
      action: "partner_staff.invitation_revoked",
      entityType: "agency_invitation",
      entityId: row.id,
      beforeData: { revoked: false },
      afterData: { revoked: true, email: row.email },
      reason: "Revoked by agency admin",
    });
  });

  return { revoked: true };
}

export async function acceptPartnerStaffInvitation(
  db: Db,
  rawInput: unknown,
): Promise<{ userId: string; email: string; role: string; companyName: string }> {
  const input = acceptPartnerInviteSchema.parse(rawInput);
  const tokenHash = hashMagicLinkToken(input.token);

  const inviteRows = await db
    .select({
      invite: agencyInvitations,
      agency: partnerAgencies,
    })
    .from(agencyInvitations)
    .innerJoin(partnerAgencies, eq(partnerAgencies.id, agencyInvitations.partnerAgencyId))
    .where(
      and(
        eq(agencyInvitations.tokenHash, tokenHash),
        isNull(agencyInvitations.acceptedAt),
        isNull(agencyInvitations.revokedAt),
        gt(agencyInvitations.expiresAt, sql`now()`),
        eq(partnerAgencies.status, "approved"),
      ),
    );

  const match = inviteRows[0];
  if (!match) {
    throw new DomainError(
      "INVALID_OR_EXPIRED_INVITATION",
      "Invitation link is invalid, expired, or no longer active",
    );
  }

  const identity = await createAuthIdentity({
    email: match.invite.email,
    password: input.password,
    fullName: input.fullName,
  });

  try {
    await db.transaction(async (tx) => {
      const marked = await tx
        .update(agencyInvitations)
        .set({ acceptedAt: sql`now()` })
        .where(
          and(
            eq(agencyInvitations.id, match.invite.id),
            isNull(agencyInvitations.acceptedAt),
            isNull(agencyInvitations.revokedAt),
          ),
        )
        .returning({ id: agencyInvitations.id });

      if (marked.length === 0) {
        throw new DomainError("INVALID_OR_EXPIRED_INVITATION", "Invitation was already used");
      }

      await tx.insert(users).values({
        id: identity.authUserId,
        email: match.invite.email,
        fullName: input.fullName,
        phone: input.phone?.trim() || null,
        role: match.invite.role as "agency_admin" | "agency_agent",
        partnerAgencyId: match.agency.id,
        isActive: true,
        emailVerifiedAt: new Date(),
      });

      await tx.insert(auditLogs).values({
        actorUserId: identity.authUserId,
        action: "partner_staff.invitation_accepted",
        entityType: "user",
        entityId: identity.authUserId,
        beforeData: null,
        afterData: {
          email: match.invite.email,
          role: match.invite.role,
          partnerAgencyId: match.agency.id,
        },
        reason: "Sub-user accepted agency invitation",
      });
    });
  } catch (err) {
    if (pgErrorInfo(err).code === "23505") {
      throw new DomainError("EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    throw err;
  }

  return {
    userId: identity.authUserId,
    email: match.invite.email,
    role: match.invite.role,
    companyName: match.agency.companyName,
  };
}

export async function setPartnerSubUserActiveStatus(
  db: Db,
  actor: SessionUser | null | undefined,
  rawTargetUserId: string,
  rawInput: unknown,
): Promise<PartnerStaffMemberDto> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: true,
    requireAgencyAdmin: true,
  });
  const targetUserId = uuidSchema.parse(rawTargetUserId);
  const input = updatePartnerStaffStatusSchema.parse(rawInput);

  if (targetUserId === ctx.staff.id && !input.isActive) {
    throw new DomainError("VALIDATION_FAILED", "You cannot deactivate your own account");
  }

  const updated = await db.transaction(async (tx) => {
    // Strictly tenant-scoped WHERE clause prevents cross-agency IDOR (ADR-02).
    const rows = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, targetUserId), eq(users.partnerAgencyId, ctx.agency.id)))
      .for("update");
    const target = rows[0];
    if (!target) {
      throw new DomainError("USER_NOT_FOUND", "Agency team member not found");
    }

    const [saved] = await tx
      .update(users)
      .set({ isActive: input.isActive })
      .where(eq(users.id, target.id))
      .returning();
    if (!saved) throw new Error("Failed to update agency team member");

    await tx.insert(auditLogs).values({
      actorUserId: ctx.staff.id,
      action: input.isActive ? "partner_staff.activated" : "partner_staff.deactivated",
      entityType: "user",
      entityId: saved.id,
      beforeData: { isActive: target.isActive },
      afterData: { isActive: saved.isActive },
      reason: input.reason ?? null,
    });

    return saved;
  });

  return {
    id: updated.id,
    email: updated.email,
    fullName: updated.fullName,
    phone: updated.phone,
    role: updated.role as "agency_admin" | "agency_agent",
    isActive: updated.isActive,
    createdAt: updated.createdAt.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* 3. Isolated Partner Net-Price Catalog (FR-09, B-01, B-08)           */
/* ------------------------------------------------------------------ */
export interface PartnerScheduleCatalogDto {
  id: string;
  wpPackageId: string;
  packageSlug: string;
  packageTitle: string;
  destinationName: string;
  durationDays: number;
  durationNights: number;
  departureDate: string;
  returnDate: string;
  bookingCutoffAt: string;
  availableSlots: number;
  isFull: boolean;
  currency: string;
  publicPriceAdult: number;
  publicPriceChild: number;
  netPriceAdult: number;
  netPriceChild: number;
  marginAdult: number;
  marginChild: number;
  priceSource: PriceSource;
  appliedDiscountPercent: number | null;
}

export async function listPartnerCatalogSchedules(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{
  agency: {
    id: string;
    agencyCode: string;
    companyName: string;
    status: string;
    tierName: string;
    defaultDiscountPercent: number;
    canBook: boolean;
  };
  schedules: PartnerScheduleCatalogDto[];
}> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
  });
  const roundingUnit = serverEnv().B2B_PRICE_ROUNDING_UNIT;

  const [publishedPkgs, scheduleRows, overrideRows] = await Promise.all([
    listPublishedPackages("en"),
    db
      .select()
      .from(tourSchedules)
      .where(and(eq(tourSchedules.status, "active"), gt(tourSchedules.bookingCutoffAt, sql`now()`)))
      .orderBy(asc(tourSchedules.departureDate)),
    db
      .select()
      .from(schedulePartnerPrices)
      .where(
        or(
          eq(schedulePartnerPrices.partnerAgencyId, ctx.agency.id),
          eq(schedulePartnerPrices.tierId, ctx.tier.id),
        ),
      ),
  ]);

  const pkgById = new Map(publishedPkgs.map((p) => [p.id, p]));
  const overridesBySchedule = new Map<string, Array<typeof schedulePartnerPrices.$inferSelect>>();
  for (const ov of overrideRows) {
    const list = overridesBySchedule.get(ov.scheduleId) ?? [];
    list.push(ov);
    overridesBySchedule.set(ov.scheduleId, list);
  }

  const catalog: PartnerScheduleCatalogDto[] = [];
  for (const s of scheduleRows) {
    const pkg = pkgById.get(s.wpPackageId);
    if (!pkg) continue; // BR-1: skip schedules whose WordPress package is not published

    const ovList = overridesBySchedule.get(s.id) ?? [];
    const agencyOverride = ovList.find((o) => o.partnerAgencyId === ctx.agency.id) ?? null;
    const tierOverride = ovList.find((o) => o.tierId === ctx.tier.id) ?? null;

    const resolved = resolveB2bUnitPrices({
      publicPriceAdult: s.publicPriceAdult,
      publicPriceChild: s.publicPriceChild,
      tierDiscountPercent: ctx.tier.defaultDiscountPercent,
      agencyOverride,
      tierOverride,
      roundingUnit,
    });

    const availableSlots = Math.max(0, s.capacity - s.reservedSlots);
    catalog.push({
      id: s.id,
      wpPackageId: s.wpPackageId,
      packageSlug: s.packageSlug,
      packageTitle: pkg.title,
      destinationName: pkg.destinationName,
      durationDays: pkg.durationDays,
      durationNights: pkg.durationNights,
      departureDate: s.departureDate,
      returnDate: s.returnDate,
      bookingCutoffAt: s.bookingCutoffAt.toISOString(),
      availableSlots,
      isFull: availableSlots === 0,
      currency: s.currency,
      publicPriceAdult: s.publicPriceAdult,
      publicPriceChild: s.publicPriceChild,
      netPriceAdult: resolved.unitAdult,
      netPriceChild: resolved.unitChild,
      marginAdult: Math.max(0, s.publicPriceAdult - resolved.unitAdult),
      marginChild: Math.max(0, s.publicPriceChild - resolved.unitChild),
      priceSource: resolved.priceSource,
      appliedDiscountPercent: resolved.appliedDiscountPercent,
    });
  }

  return {
    agency: {
      id: ctx.agency.id,
      agencyCode: ctx.agency.agencyCode,
      companyName: ctx.agency.companyName,
      status: ctx.agency.status,
      tierName: ctx.tier.name,
      defaultDiscountPercent: ctx.tier.defaultDiscountPercent,
      canBook: ctx.agency.status === "approved",
    },
    schedules: catalog,
  };
}

/* ------------------------------------------------------------------ */
/* 4. B2B Partner Booking Flow — DOKU & Manual Bank Transfer (FR-11)   */
/* ------------------------------------------------------------------ */
export interface PartnerBookingCreatedResult {
  bookingId: string;
  bookingReference: string;
  paymentMethod: "doku" | "bank_transfer_manual";
  invoiceNumber: string;
  paymentUrl: string | null;
  totalNetAmount: number;
  totalPublicAmount: number;
  currency: string;
  expiresAt: string;
}

export async function createPartnerHubBooking(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInput: unknown,
  context: { partnerOrigin: string; policy?: BookingPolicy },
): Promise<PartnerBookingCreatedResult> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: true,
  });
  const input = partnerBookingInputSchema.parse(rawInput);
  const policy = context.policy ?? bookingPolicyFromEnv();

  const [scheduleRow] = await db
    .select({
      id: tourSchedules.id,
      wpPackageId: tourSchedules.wpPackageId,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      currency: tourSchedules.currency,
    })
    .from(tourSchedules)
    .where(eq(tourSchedules.id, input.scheduleId));
  if (!scheduleRow) {
    throw new DomainError("SCHEDULE_NOT_FOUND", "Departure schedule not found");
  }

  const publishedPkg = await verifyPackagePublished(scheduleRow.wpPackageId, "en");
  if (!publishedPkg) {
    throw new DomainError("PACKAGE_NOT_PUBLISHED", "Tour package is not open for booking");
  }

  const created = await createBooking(
    db,
    {
      actor: {
        channel: "b2b_partner",
        userId: ctx.staff.id,
        partnerAgencyId: ctx.agency.id,
      },
      packageTitle: publishedPkg.title,
      request: {
        scheduleId: input.scheduleId,
        adultCount: input.adultCount,
        childCount: input.childCount,
        contact: input.contact,
        participants: input.participants,
        paymentMethod: input.paymentMethod,
        paymentPlan: "full",
        agencyBookingRef: input.agencyBookingRef ?? null,
      },
    },
    policy,
  );

  if (input.paymentMethod === "bank_transfer_manual") {
    const invoiceNumber = `BT-${created.bookingReference}`;
    const idempotencyKey = `bt-${created.id}-1`;

    await db.transaction(async (tx) => {
      await tx.insert(payments).values({
        bookingId: created.id,
        paymentType: "full",
        paymentMethod: "bank_transfer_manual",
        provider: null,
        idempotencyKey,
        invoiceNumber,
        amount: created.totalAmount,
        status: "pending",
      });

      // DECISIONS.md B-09: Route emails strictly to B2B partner (agent + agency finance), NEVER end traveler!
      const partnerRecipients = new Set<string>([
        ctx.staff.email.toLowerCase(),
        ctx.agency.contactEmail.toLowerCase(),
      ]);

      for (const recipient of partnerRecipients) {
        await enqueueTransactionalEmail(tx, {
          bookingId: created.id,
          partnerAgencyId: ctx.agency.id,
          recipientEmail: recipient,
          templateName: "partner_bank_transfer_instructions",
          payload: {
            bookingReference: created.bookingReference,
            packageTitle: publishedPkg.title,
            departureDate: scheduleRow.departureDate,
            returnDate: scheduleRow.returnDate,
            adultCount: input.adultCount,
            childCount: input.childCount,
            totalAmount: created.totalAmount,
            currency: scheduleRow.currency,
            contactName: ctx.agency.companyName,
            paymentInvoiceNumber: invoiceNumber,
            expiresAt: created.expiresAt!.toISOString(),
          },
        });
      }
    });

    await processPendingEmailOutbox(db);

    return {
      bookingId: created.id,
      bookingReference: created.bookingReference,
      paymentMethod: "bank_transfer_manual",
      invoiceNumber,
      paymentUrl: null,
      totalNetAmount: created.totalAmount,
      totalPublicAmount: created.totalPublicAmount,
      currency: scheduleRow.currency,
      expiresAt: created.expiresAt!.toISOString(),
    };
  }

  // DOKU Instant Net-Rate Payment Path (ADR-06: insert pending payment BEFORE DOKU call)
  const invoiceNumber = `PAY-${created.bookingReference}-1`;
  const idempotencyKey = `doku-${created.id}-1`;
  const callbackReturnUrl = `${context.partnerOrigin.replace(/\/$/, "")}/partner/bookings/${created.id}`;

  const [paymentRow] = await db
    .insert(payments)
    .values({
      bookingId: created.id,
      paymentType: "full",
      paymentMethod: "doku",
      provider: "DOKU",
      idempotencyKey,
      invoiceNumber,
      amount: created.totalAmount,
      status: "pending",
    })
    .returning({ id: payments.id });
  if (!paymentRow) throw new Error("Failed to insert partner DOKU payment record");

  let gatewayInvoice;
  try {
    // Pass partner staff email to DOKU rather than end-traveler email so net prices never leak (B-09)
    gatewayInvoice = await createDokuPaymentInvoice({
      idempotencyKey,
      invoiceNumber,
      bookingReference: created.bookingReference,
      amount: created.totalAmount,
      currency: scheduleRow.currency,
      customerName: ctx.agency.companyName,
      customerEmail: ctx.staff.email,
      customerPhone: ctx.agency.contactPhone,
      callbackReturnUrl,
      holdMinutes: policy.holdMinutesDoku,
    });
  } catch (err) {
    await db.update(payments).set({ status: "failed" }).where(eq(payments.id, paymentRow.id));
    await cancelBooking(db, {
      bookingId: created.id,
      actorUserId: ctx.staff.id,
      reason: "Partner DOKU invoice creation failed",
    });
    throw err;
  }

  await db
    .update(payments)
    .set({
      paymentUrl: gatewayInvoice.paymentUrl,
      providerReference: gatewayInvoice.providerReference,
    })
    .where(eq(payments.id, paymentRow.id));

  return {
    bookingId: created.id,
    bookingReference: created.bookingReference,
    paymentMethod: "doku",
    invoiceNumber,
    paymentUrl: gatewayInvoice.paymentUrl,
    totalNetAmount: created.totalAmount,
    totalPublicAmount: created.totalPublicAmount,
    currency: scheduleRow.currency,
    expiresAt: created.expiresAt!.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* 5. Agency-Wide Booking History & Detail (FR-13, DECISIONS.md A5)    */
/* ------------------------------------------------------------------ */
export interface PartnerBookingSummaryDto {
  id: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  packageTitle: string;
  departureDate: string;
  returnDate: string;
  endTravelerLeadName: string;
  adultCount: number;
  childCount: number;
  totalNetAmount: number;
  totalPublicAmount: number;
  estimatedMargin: number;
  currency: string;
  status: BookingStatus;
  bookedByName: string;
  bookedByEmail: string;
  createdAt: string;
}

export interface PartnerBookingDetailDto extends PartnerBookingSummaryDto {
  endTravelerEmail: string;
  endTravelerPhone: string;
  pricingTierSnapshot: string | null;
  priceSource: PriceSource;
  appliedDiscountPercent: number | null;
  unitNetAdult: number;
  unitNetChild: number;
  expiresAt: string | null;
  canMutate: boolean;
  invoiceDocumentNumber: string;
  receiptDocumentNumber: string | null;
  bankInstructions: BankSettlementInstructionsDto;
  payment: {
    id: string;
    paymentMethod: string;
    invoiceNumber: string;
    providerReference: string | null;
    status: string;
    paymentUrl: string | null;
    paidAt: string | null;
  } | null;
  participants: Array<{
    id: string;
    fullName: string;
    participantType: "adult" | "child";
    identityNumber: string | null;
    specialRequests: string | null;
  }>;
}

export async function listPartnerAgencyBookings(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{
  agency: {
    id: string;
    agencyCode: string;
    companyName: string;
    status: string;
    tierName: string;
    defaultDiscountPercent: number;
  };
  bookings: PartnerBookingSummaryDto[];
}> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
  });

  const rows = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookedByName: users.fullName,
      bookedByEmail: users.email,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .leftJoin(users, eq(users.id, bookings.userId))
    .where(eq(bookings.partnerAgencyId, ctx.agency.id))
    .orderBy(desc(bookings.createdAt));

  return {
    agency: {
      id: ctx.agency.id,
      agencyCode: ctx.agency.agencyCode,
      companyName: ctx.agency.companyName,
      status: ctx.agency.status,
      tierName: ctx.tier.name,
      defaultDiscountPercent: ctx.tier.defaultDiscountPercent,
    },
    bookings: rows.map((r) => ({
      id: r.booking.id,
      bookingReference: r.booking.bookingReference,
      agencyBookingRef: r.booking.agencyBookingRef,
      packageTitle: r.booking.packageTitleSnapshot,
      departureDate: r.departureDate,
      returnDate: r.returnDate,
      endTravelerLeadName: r.booking.contactName,
      adultCount: r.booking.adultCount,
      childCount: r.booking.childCount,
      totalNetAmount: r.booking.totalAmount,
      totalPublicAmount: r.booking.totalPublicAmount,
      estimatedMargin: Math.max(0, r.booking.totalPublicAmount - r.booking.totalAmount),
      currency: r.booking.currency,
      status: r.booking.status,
      bookedByName: r.bookedByName ?? "Agency Staff",
      bookedByEmail: r.bookedByEmail ?? ctx.agency.contactEmail,
      createdAt: r.booking.createdAt.toISOString(),
    })),
  };
}

export async function getPartnerAgencyBookingDetail(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
): Promise<PartnerBookingDetailDto> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
  });
  const bookingId = uuidSchema.parse(rawBookingId);

  // Strictly scoped to ctx.agency.id (ADR-02 — cross-agency IDs return BOOKING_NOT_FOUND).
  const rows = await db
    .select({
      booking: bookings,
      departureDate: tourSchedules.departureDate,
      returnDate: tourSchedules.returnDate,
      bookedByName: users.fullName,
      bookedByEmail: users.email,
    })
    .from(bookings)
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .leftJoin(users, eq(users.id, bookings.userId))
    .where(
      and(
        eq(bookings.id, bookingId),
        eq(bookings.partnerAgencyId, ctx.agency.id),
      ),
    );

  const match = rows[0];
  if (!match) {
    throw new DomainError("BOOKING_NOT_FOUND", "Partner booking not found");
  }

  const [participantRows, paymentRows] = await Promise.all([
    db
      .select()
      .from(bookingParticipants)
      .where(eq(bookingParticipants.bookingId, match.booking.id))
      .orderBy(asc(bookingParticipants.createdAt)),
    db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, match.booking.id))
      .orderBy(desc(payments.createdAt))
      .limit(1),
  ]);

  const latestPayment = paymentRows[0];
  const env = serverEnv();
  const isPaid = latestPayment?.status === "paid";
  const paidDate = latestPayment ? (latestPayment.paidAt ?? latestPayment.updatedAt) : null;

  return {
    id: match.booking.id,
    bookingReference: match.booking.bookingReference,
    agencyBookingRef: match.booking.agencyBookingRef,
    packageTitle: match.booking.packageTitleSnapshot,
    departureDate: match.departureDate,
    returnDate: match.returnDate,
    endTravelerLeadName: match.booking.contactName,
    endTravelerEmail: match.booking.contactEmail,
    endTravelerPhone: match.booking.contactPhone,
    adultCount: match.booking.adultCount,
    childCount: match.booking.childCount,
    pricingTierSnapshot: match.booking.pricingTierSnapshot,
    priceSource: match.booking.priceSource,
    appliedDiscountPercent: match.booking.appliedDiscountPercent,
    unitNetAdult: match.booking.unitAppliedPriceAdult,
    unitNetChild: match.booking.unitAppliedPriceChild,
    totalNetAmount: match.booking.totalAmount,
    totalPublicAmount: match.booking.totalPublicAmount,
    estimatedMargin: Math.max(
      0,
      match.booking.totalPublicAmount - match.booking.totalAmount,
    ),
    currency: match.booking.currency,
    status: match.booking.status,
    expiresAt: match.booking.expiresAt ? match.booking.expiresAt.toISOString() : null,
    canMutate: ctx.agency.status === "approved",
    invoiceDocumentNumber: formatCommercialInvoiceNumber(
      match.booking.bookingReference,
      match.booking.id,
      match.booking.createdAt,
    ),
    receiptDocumentNumber:
      isPaid && latestPayment && paidDate
        ? formatPaymentReceiptNumber(match.booking.bookingReference, latestPayment.id, paidDate)
        : null,
    bankInstructions: {
      bankName: env.SETTLEMENT_BANK_NAME,
      accountNumber: env.SETTLEMENT_BANK_ACCOUNT_NUMBER,
      accountHolder: env.SETTLEMENT_BANK_ACCOUNT_HOLDER,
    },
    bookedByName: match.bookedByName ?? "Agency Staff",
    bookedByEmail: match.bookedByEmail ?? ctx.agency.contactEmail,
    createdAt: match.booking.createdAt.toISOString(),
    payment: latestPayment
      ? {
          id: latestPayment.id,
          paymentMethod: latestPayment.paymentMethod,
          invoiceNumber: latestPayment.invoiceNumber,
          providerReference: latestPayment.providerReference,
          status: latestPayment.status,
          paymentUrl: latestPayment.paymentUrl,
          paidAt: latestPayment.paidAt ? latestPayment.paidAt.toISOString() : null,
        }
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

/* ------------------------------------------------------------------ */
/* 6. Partner Bank-Transfer Reference Submission & Finance Summary     */
/* ------------------------------------------------------------------ */

export async function submitPartnerBankTransferReference(
  db: Db,
  actor: SessionUser | null | undefined,
  rawBookingId: string,
  rawInput: unknown,
): Promise<{
  bookingId: string;
  paymentId: string;
  paymentInvoiceNumber: string;
  submittedBankReference: string;
}> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: true,
  });
  const bookingId = uuidSchema.parse(rawBookingId);
  const input = submitPartnerBankTransferReferenceSchema.parse(rawInput);

  const formattedReference = input.payerBankName?.trim()
    ? `${input.payerBankName.trim()}: ${input.bankReference}`
    : input.bankReference;

  return db.transaction(async (tx) => {
    const lockedBookings = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.partnerAgencyId, ctx.agency.id)))
      .for("update");
    const booking = lockedBookings[0];
    if (!booking) {
      throw new DomainError("BOOKING_NOT_FOUND", "Partner booking not found");
    }

    if (
      booking.status !== "pending_payment" ||
      (booking.expiresAt !== null && booking.expiresAt.getTime() <= Date.now())
    ) {
      throw new DomainError(
        "BOOKING_NOT_PAYABLE",
        "Booking hold has expired or is no longer awaiting bank transfer",
      );
    }

    const paymentRows = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.bookingId, booking.id),
          eq(payments.paymentMethod, "bank_transfer_manual"),
        ),
      )
      .orderBy(desc(payments.createdAt))
      .for("update");

    const targetPayment = paymentRows[0];
    if (!targetPayment) {
      throw new DomainError(
        "PAYMENT_METHOD_NOT_ALLOWED",
        "This reservation does not use manual bank transfer",
      );
    }

    if (targetPayment.status === "paid") {
      throw new DomainError("BOOKING_NOT_PAYABLE", "Payment has already been verified");
    }

    await tx
      .update(payments)
      .set({ providerReference: formattedReference })
      .where(eq(payments.id, targetPayment.id));

    await tx.insert(auditLogs).values({
      actorUserId: ctx.staff.id,
      action: "payment.bank_transfer_reference_submitted",
      entityType: "payment",
      entityId: targetPayment.id,
      beforeData: { providerReference: targetPayment.providerReference },
      afterData: {
        providerReference: formattedReference,
        transferNote: input.transferNote?.trim() || null,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
      },
      reason: input.transferNote?.trim() || "Partner submitted bank transfer reference",
    });

    return {
      bookingId: booking.id,
      paymentId: targetPayment.id,
      paymentInvoiceNumber: targetPayment.invoiceNumber,
      submittedBankReference: formattedReference,
    };
  });
}

export interface PartnerOpenBankTransferItemDto {
  bookingId: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  packageTitle: string;
  departureDate: string;
  totalNetAmount: number;
  currency: string;
  paymentId: string;
  paymentInvoiceNumber: string;
  submittedBankReference: string | null;
  holdExpiresAt: string | null;
  invoiceDocumentNumber: string;
}

export interface PartnerSettledTransactionItemDto {
  bookingId: string;
  bookingReference: string;
  agencyBookingRef: string | null;
  packageTitle: string;
  departureDate: string;
  paymentMethod: string;
  paymentInvoiceNumber: string;
  settlementReference: string;
  paidAt: string;
  totalNetAmount: number;
  estimatedMargin: number;
  currency: string;
  invoiceDocumentNumber: string;
  receiptDocumentNumber: string;
}

export interface PartnerFinancialSummaryDto {
  agency: {
    id: string;
    agencyCode: string;
    companyName: string;
    status: string;
    tierName: string;
    canSubmitTransferReference: boolean;
  };
  kpis: {
    openBankTransferCount: number;
    openBankTransferAmount: number;
    settledCount: number;
    settledNetAmount: number;
    settledEstimatedMargin: number;
    currency: string;
  };
  bankInstructions: BankSettlementInstructionsDto;
  deferredModules: {
    b2bCreditEnabled: boolean;
    whiteLabelVoucherEnabled: boolean;
  };
  openBankTransfers: PartnerOpenBankTransferItemDto[];
  settledTransactions: PartnerSettledTransactionItemDto[];
}

export async function getPartnerFinancialSummary(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<PartnerFinancialSummaryDto> {
  const ctx = await resolveVerifiedPartnerTenant(db, actor, {
    requireApprovedForMutation: false,
  });
  const env = serverEnv();

  const rows = await db
    .select({
      booking: bookings,
      payment: payments,
      departureDate: tourSchedules.departureDate,
    })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .innerJoin(tourSchedules, eq(tourSchedules.id, bookings.scheduleId))
    .where(eq(bookings.partnerAgencyId, ctx.agency.id))
    .orderBy(desc(payments.createdAt));

  const openBankTransfers: PartnerOpenBankTransferItemDto[] = [];
  const settledTransactions: PartnerSettledTransactionItemDto[] = [];
  const seenOpenBookings = new Set<string>();
  const seenSettledPayments = new Set<string>();

  let openBankTransferAmount = 0;
  let settledNetAmount = 0;
  let settledEstimatedMargin = 0;

  for (const r of rows) {
    const invoiceDocNo = formatCommercialInvoiceNumber(
      r.booking.bookingReference,
      r.booking.id,
      r.booking.createdAt,
    );

    if (r.payment.status === "paid" && !seenSettledPayments.has(r.payment.id)) {
      seenSettledPayments.add(r.payment.id);
      const paidDate = r.payment.paidAt ?? r.payment.updatedAt;
      const margin = Math.max(0, r.booking.totalPublicAmount - r.booking.totalAmount);
      settledNetAmount += r.payment.amount;
      settledEstimatedMargin += margin;
      settledTransactions.push({
        bookingId: r.booking.id,
        bookingReference: r.booking.bookingReference,
        agencyBookingRef: r.booking.agencyBookingRef,
        packageTitle: r.booking.packageTitleSnapshot,
        departureDate: r.departureDate,
        paymentMethod: r.payment.paymentMethod,
        paymentInvoiceNumber: r.payment.invoiceNumber,
        settlementReference: r.payment.providerReference ?? r.payment.invoiceNumber,
        paidAt: paidDate.toISOString(),
        totalNetAmount: r.payment.amount,
        estimatedMargin: margin,
        currency: r.booking.currency,
        invoiceDocumentNumber: invoiceDocNo,
        receiptDocumentNumber: formatPaymentReceiptNumber(
          r.booking.bookingReference,
          r.payment.id,
          paidDate,
        ),
      });
    } else if (
      r.payment.paymentMethod === "bank_transfer_manual" &&
      r.payment.status === "pending" &&
      r.booking.status === "pending_payment" &&
      !seenOpenBookings.has(r.booking.id)
    ) {
      seenOpenBookings.add(r.booking.id);
      openBankTransferAmount += r.payment.amount;
      openBankTransfers.push({
        bookingId: r.booking.id,
        bookingReference: r.booking.bookingReference,
        agencyBookingRef: r.booking.agencyBookingRef,
        packageTitle: r.booking.packageTitleSnapshot,
        departureDate: r.departureDate,
        totalNetAmount: r.payment.amount,
        currency: r.booking.currency,
        paymentId: r.payment.id,
        paymentInvoiceNumber: r.payment.invoiceNumber,
        submittedBankReference: r.payment.providerReference,
        holdExpiresAt: r.booking.expiresAt ? r.booking.expiresAt.toISOString() : null,
        invoiceDocumentNumber: invoiceDocNo,
      });
    }
  }

  return {
    agency: {
      id: ctx.agency.id,
      agencyCode: ctx.agency.agencyCode,
      companyName: ctx.agency.companyName,
      status: ctx.agency.status,
      tierName: ctx.tier.name,
      canSubmitTransferReference: ctx.agency.status === "approved",
    },
    kpis: {
      openBankTransferCount: openBankTransfers.length,
      openBankTransferAmount,
      settledCount: settledTransactions.length,
      settledNetAmount,
      settledEstimatedMargin,
      currency: "IDR",
    },
    bankInstructions: {
      bankName: env.SETTLEMENT_BANK_NAME,
      accountNumber: env.SETTLEMENT_BANK_ACCOUNT_NUMBER,
      accountHolder: env.SETTLEMENT_BANK_ACCOUNT_HOLDER,
    },
    deferredModules: {
      b2bCreditEnabled: env.FEATURE_B2B_CREDIT,
      whiteLabelVoucherEnabled: env.FEATURE_WHITE_LABEL_VOUCHER,
    },
    openBankTransfers,
    settledTransactions,
  };
}

/* Request-scoped wrappers for Server Components & Route Handlers */

export async function getCurrentPartnerPortalGuardState(): Promise<
  | { state: "unauthenticated" }
  | { state: "forbidden"; email: string; reason: string }
  | {
      state: "authorized";
      staff: { id: string; fullName: string; email: string; role: "agency_admin" | "agency_agent" };
      agency: { id: string; agencyCode: string; companyName: string; status: "approved" | "suspended"; tierName: string };
    }
> {
  const actor = await getCurrentSessionUser();
  if (!actor) return { state: "unauthenticated" };
  if (!process.env.DATABASE_URL) {
    return { state: "forbidden", email: actor.email, reason: "Database connection is not configured" };
  }
  try {
    const ctx = await resolveVerifiedPartnerTenant(getDb(), actor, {
      requireApprovedForMutation: false,
    });
    return {
      state: "authorized",
      staff: {
        id: ctx.staff.id,
        fullName: ctx.staff.fullName,
        email: ctx.staff.email,
        role: ctx.staff.role as "agency_admin" | "agency_agent",
      },
      agency: {
        id: ctx.agency.id,
        agencyCode: ctx.agency.agencyCode,
        companyName: ctx.agency.companyName,
        status: ctx.agency.status as "approved" | "suspended",
        tierName: ctx.tier.name,
      },
    };
  } catch (err) {
    return {
      state: "forbidden",
      email: actor.email,
      reason: err instanceof Error ? err.message : "Partner access denied",
    };
  }
}

export async function registerPartnerAgencyForCurrentRequest(
  rawInput: unknown,
  context: { clientIp: string },
) {
  return registerPartnerAgency(requireConfiguredDb(), rawInput, context);
}

export async function listPartnerCatalogSchedulesForCurrentRequest() {
  const actor = await getCurrentSessionUser();
  return listPartnerCatalogSchedules(requireConfiguredDb(), actor);
}

export async function createPartnerHubBookingForCurrentRequest(
  rawInput: unknown,
  context: { partnerOrigin: string },
) {
  const actor = await getCurrentSessionUser();
  return createPartnerHubBooking(requireConfiguredDb(), actor, rawInput, context);
}

export async function listPartnerAgencyBookingsForCurrentRequest() {
  const actor = await getCurrentSessionUser();
  return listPartnerAgencyBookings(requireConfiguredDb(), actor);
}

export async function getPartnerAgencyBookingDetailForCurrentRequest(bookingId: string) {
  const actor = await getCurrentSessionUser();
  return getPartnerAgencyBookingDetail(requireConfiguredDb(), actor, bookingId);
}

export async function listPartnerTeamForCurrentRequest() {
  const actor = await getCurrentSessionUser();
  return listPartnerTeam(requireConfiguredDb(), actor);
}

export async function invitePartnerStaffMemberForCurrentRequest(
  rawInput: unknown,
  context: { partnerOrigin: string },
) {
  const actor = await getCurrentSessionUser();
  return invitePartnerStaffMember(requireConfiguredDb(), actor, rawInput, context);
}

export async function revokePartnerStaffInvitationForCurrentRequest(invitationId: string) {
  const actor = await getCurrentSessionUser();
  return revokePartnerStaffInvitation(requireConfiguredDb(), actor, invitationId);
}

export async function acceptPartnerStaffInvitationForCurrentRequest(rawInput: unknown) {
  return acceptPartnerStaffInvitation(requireConfiguredDb(), rawInput);
}

export async function setPartnerSubUserActiveStatusForCurrentRequest(
  targetUserId: string,
  rawInput: unknown,
) {
  const actor = await getCurrentSessionUser();
  return setPartnerSubUserActiveStatus(requireConfiguredDb(), actor, targetUserId, rawInput);
}

export async function submitPartnerBankTransferReferenceForCurrentRequest(
  bookingId: string,
  rawInput: unknown,
) {
  const actor = await getCurrentSessionUser();
  return submitPartnerBankTransferReference(requireConfiguredDb(), actor, bookingId, rawInput);
}

export async function getPartnerFinancialSummaryForCurrentRequest() {
  const actor = await getCurrentSessionUser();
  return getPartnerFinancialSummary(requireConfiguredDb(), actor);
}
