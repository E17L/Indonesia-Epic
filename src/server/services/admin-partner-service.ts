import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { auditLogs, partnerAgencies, partnerTiers } from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { adminReviewPartnerInputSchema } from "@/server/domain/partner-schemas";
import { requireAdminActor } from "@/server/services/auth-service";
import {
  enqueueTransactionalEmail,
  processPendingEmailOutbox,
} from "@/server/services/email-outbox-service";

export interface AdminPartnerAgencyDto {
  id: string;
  agencyCode: string;
  companyName: string;
  legalBusinessName: string | null;
  taxIdNpwp: string | null;
  businessLicenseNumber: string | null;
  contactEmail: string;
  contactPhone: string;
  address: string | null;
  tierId: string;
  tierName: string;
  tierDiscountPercent: number;
  status: "pending_approval" | "approved" | "rejected" | "suspended";
  approvedAt: string | null;
  createdAt: string;
}

export interface AdminPartnerTierOptionDto {
  id: string;
  name: string;
  defaultDiscountPercent: number;
}

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export async function listAdminPartnerAgencies(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<{
  agencies: AdminPartnerAgencyDto[];
  tierOptions: AdminPartnerTierOptionDto[];
}> {
  assertAdmin(actor);

  const [agencyRows, tierRows] = await Promise.all([
    db
      .select({
        agency: partnerAgencies,
        tierName: partnerTiers.name,
        tierDiscountPercent: partnerTiers.defaultDiscountPercent,
      })
      .from(partnerAgencies)
      .innerJoin(partnerTiers, eq(partnerTiers.id, partnerAgencies.tierId))
      .orderBy(desc(partnerAgencies.createdAt)),
    db
      .select({
        id: partnerTiers.id,
        name: partnerTiers.name,
        defaultDiscountPercent: partnerTiers.defaultDiscountPercent,
      })
      .from(partnerTiers)
      .where(eq(partnerTiers.isActive, true))
      .orderBy(asc(partnerTiers.defaultDiscountPercent)),
  ]);

  return {
    agencies: agencyRows.map((r) => ({
      id: r.agency.id,
      agencyCode: r.agency.agencyCode,
      companyName: r.agency.companyName,
      legalBusinessName: r.agency.legalBusinessName,
      taxIdNpwp: r.agency.taxIdNpwp,
      businessLicenseNumber: r.agency.businessLicenseNumber,
      contactEmail: r.agency.contactEmail,
      contactPhone: r.agency.contactPhone,
      address: r.agency.address,
      tierId: r.agency.tierId,
      tierName: r.tierName,
      tierDiscountPercent: r.tierDiscountPercent,
      status: r.agency.status as AdminPartnerAgencyDto["status"],
      approvedAt: r.agency.approvedAt ? r.agency.approvedAt.toISOString() : null,
      createdAt: r.agency.createdAt.toISOString(),
    })),
    tierOptions: tierRows,
  };
}

const uuidSchema = z.uuid();

/**
 * Approves (with tier assignment), rejects, or suspends a B2B partner agency (`FR-08`),
 * auditing the change and queueing a partner status notification email (`FR-17`).
 */
export async function reviewAdminPartnerAgency(
  db: Db,
  actor: SessionUser | null | undefined,
  rawAgencyId: string,
  rawInput: unknown,
): Promise<AdminPartnerAgencyDto> {
  const admin = assertAdmin(actor);
  const agencyId = uuidSchema.parse(rawAgencyId);
  const input = adminReviewPartnerInputSchema.parse(rawInput);

  const result = await db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(partnerAgencies)
      .where(eq(partnerAgencies.id, agencyId))
      .for("update");
    const existing = locked[0];
    if (!existing) {
      throw new DomainError("AGENCY_NOT_FOUND", "Partner agency not found");
    }

    const nextTierId = input.tierId ?? existing.tierId;
    const tierRows = await tx
      .select()
      .from(partnerTiers)
      .where(eq(partnerTiers.id, nextTierId));
    const targetTier = tierRows[0];
    if (!targetTier || (input.status === "approved" && !targetTier.isActive)) {
      throw new DomainError("TIER_NOT_FOUND", "Selected partner tier is invalid or inactive");
    }

    const isApproving = input.status === "approved";
    const [updated] = await tx
      .update(partnerAgencies)
      .set({
        status: input.status,
        tierId: targetTier.id,
        approvedBy: isApproving ? admin.id : existing.approvedBy,
        approvedAt: isApproving ? new Date() : existing.approvedAt,
      })
      .where(eq(partnerAgencies.id, existing.id))
      .returning();

    if (!updated) throw new Error("Failed to update partner agency");

    await tx.insert(auditLogs).values({
      actorUserId: admin.id,
      action: `partner_agency.${input.status}`,
      entityType: "partner_agency",
      entityId: updated.id,
      beforeData: { status: existing.status, tierId: existing.tierId },
      afterData: { status: updated.status, tierId: updated.tierId, tierName: targetTier.name },
      reason: input.reason,
    });

    await enqueueTransactionalEmail(tx, {
      bookingId: null,
      partnerAgencyId: updated.id,
      recipientEmail: updated.contactEmail,
      templateName: "partner_status_updated",
      payload: {
        companyName: updated.companyName,
        agencyCode: updated.agencyCode,
        status: input.status,
        tierName: targetTier.name,
        reason: input.reason,
      },
    });

    return { updated, targetTier };
  });

  await processPendingEmailOutbox(db);

  return {
    id: result.updated.id,
    agencyCode: result.updated.agencyCode,
    companyName: result.updated.companyName,
    legalBusinessName: result.updated.legalBusinessName,
    taxIdNpwp: result.updated.taxIdNpwp,
    businessLicenseNumber: result.updated.businessLicenseNumber,
    contactEmail: result.updated.contactEmail,
    contactPhone: result.updated.contactPhone,
    address: result.updated.address,
    tierId: result.updated.tierId,
    tierName: result.targetTier.name,
    tierDiscountPercent: result.targetTier.defaultDiscountPercent,
    status: result.updated.status as AdminPartnerAgencyDto["status"],
    approvedAt: result.updated.approvedAt ? result.updated.approvedAt.toISOString() : null,
    createdAt: result.updated.createdAt.toISOString(),
  };
}

/* Request-scoped convenience wrappers */

export async function listAdminPartnerAgenciesForCurrentRequest() {
  const actor = await requireAdminActor();
  if (!process.env.DATABASE_URL) {
    return { agencies: [] as AdminPartnerAgencyDto[], tierOptions: [] as AdminPartnerTierOptionDto[] };
  }
  return listAdminPartnerAgencies(getDb(), actor);
}

export async function reviewAdminPartnerAgencyForCurrentRequest(
  agencyId: string,
  rawInput: unknown,
) {
  const actor = await requireAdminActor();
  return reviewAdminPartnerAgency(requireConfiguredDb(), actor, agencyId, rawInput);
}
