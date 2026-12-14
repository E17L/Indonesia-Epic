import "server-only";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin } from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { auditLogs, partnerTiers } from "@/server/db/schema";
import { pgErrorInfo, type Db } from "@/server/db/types";
import {
  createPartnerTierInputSchema,
  updatePartnerTierInputSchema,
} from "@/server/domain/admin-schemas";
import { DomainError } from "@/server/domain/errors";
import { requireAdminActor } from "@/server/services/auth-service";

export interface AdminPartnerTierDto {
  id: string;
  name: string;
  defaultDiscountPercent: number;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const uuidSchema = z.uuid();

function toTierDto(row: typeof partnerTiers.$inferSelect): AdminPartnerTierDto {
  return {
    id: row.id,
    name: row.name,
    defaultDiscountPercent: row.defaultDiscountPercent,
    description: row.description,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function tierAuditSnapshot(row: typeof partnerTiers.$inferSelect) {
  return {
    name: row.name,
    defaultDiscountPercent: row.defaultDiscountPercent,
    description: row.description,
    isActive: row.isActive,
  };
}

function requireConfiguredDb(): Db {
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }
  return getDb();
}

export async function listAdminPartnerTiers(
  db: Db,
  actor: SessionUser | null | undefined,
): Promise<AdminPartnerTierDto[]> {
  assertAdmin(actor);
  const rows = await db
    .select()
    .from(partnerTiers)
    .orderBy(asc(partnerTiers.defaultDiscountPercent), asc(partnerTiers.name));
  return rows.map(toTierDto);
}

export async function createAdminPartnerTier(
  db: Db,
  actor: SessionUser | null | undefined,
  rawInput: unknown,
): Promise<AdminPartnerTierDto> {
  const admin = assertAdmin(actor);
  const input = createPartnerTierInputSchema.parse(rawInput);

  try {
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(partnerTiers)
        .values({
          name: input.name,
          defaultDiscountPercent: input.defaultDiscountPercent,
          description: input.description ?? null,
          isActive: input.isActive,
        })
        .returning();
      if (!row) throw new Error("Tier insert returned no row");

      await tx.insert(auditLogs).values({
        actorUserId: admin.id,
        action: "partner_tier.create",
        entityType: "partner_tier",
        entityId: row.id,
        beforeData: null,
        afterData: tierAuditSnapshot(row),
        reason: input.reason ?? null,
      });

      return row;
    });
    return toTierDto(created);
  } catch (err) {
    if (pgErrorInfo(err).code === "23505") {
      throw new DomainError("DUPLICATE_TIER_NAME", `Partner tier "${input.name}" already exists`);
    }
    throw err;
  }
}

export async function updateAdminPartnerTier(
  db: Db,
  actor: SessionUser | null | undefined,
  rawTierId: string,
  rawPatch: unknown,
): Promise<AdminPartnerTierDto> {
  const admin = assertAdmin(actor);
  const tierId = uuidSchema.parse(rawTierId);
  const patch = updatePartnerTierInputSchema.parse(rawPatch);

  try {
    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(partnerTiers)
        .where(eq(partnerTiers.id, tierId))
        .for("update");
      const existing = rows[0];
      if (!existing) {
        throw new DomainError("TIER_NOT_FOUND", "Partner tier not found");
      }

      const [row] = await tx
        .update(partnerTiers)
        .set({
          name: patch.name ?? existing.name,
          defaultDiscountPercent: patch.defaultDiscountPercent ?? existing.defaultDiscountPercent,
          description: patch.description !== undefined ? patch.description : existing.description,
          isActive: patch.isActive ?? existing.isActive,
        })
        .where(eq(partnerTiers.id, existing.id))
        .returning();
      if (!row) throw new Error("Tier update returned no row");

      await tx.insert(auditLogs).values({
        actorUserId: admin.id,
        action: "partner_tier.update",
        entityType: "partner_tier",
        entityId: row.id,
        beforeData: tierAuditSnapshot(existing),
        afterData: tierAuditSnapshot(row),
        reason: patch.reason ?? null,
      });

      return row;
    });
    return toTierDto(updated);
  } catch (err) {
    if (pgErrorInfo(err).code === "23505") {
      throw new DomainError("DUPLICATE_TIER_NAME", "Another partner tier already uses this name");
    }
    throw err;
  }
}

/* Request-scoped convenience wrappers for Route Handlers & Server Components */

export async function listAdminPartnerTiersForCurrentRequest(): Promise<AdminPartnerTierDto[]> {
  const actor = await requireAdminActor();
  if (!process.env.DATABASE_URL) return [];
  return listAdminPartnerTiers(getDb(), actor);
}

export async function createAdminPartnerTierForCurrentRequest(
  rawInput: unknown,
): Promise<AdminPartnerTierDto> {
  const actor = await requireAdminActor();
  return createAdminPartnerTier(requireConfiguredDb(), actor, rawInput);
}

export async function updateAdminPartnerTierForCurrentRequest(
  tierId: string,
  rawPatch: unknown,
): Promise<AdminPartnerTierDto> {
  const actor = await requireAdminActor();
  return updateAdminPartnerTier(requireConfiguredDb(), actor, tierId, rawPatch);
}
