import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import { getAdminOverviewStats } from "@/server/services/admin-overview-service";
import {
  createAdminSchedule,
  listAdminSchedules,
  updateAdminSchedule,
} from "@/server/services/admin-schedule-service";
import {
  createAdminPartnerTier,
  listAdminPartnerTiers,
  updateAdminPartnerTier,
} from "@/server/services/admin-tier-service";
import * as authService from "@/server/services/auth-service";
import { createBooking } from "@/server/services/booking-service";
import {
  bookingRequest,
  createTestDb,
  insertAgencyWithAgent,
  insertCustomer,
  testPolicy,
  type TestDb,
} from "../support/db";

import { PATCH as patchScheduleRoute } from "@/app/api/admin/schedules/[id]/route";
import { GET as getSchedulesRoute, POST as postSchedulesRoute } from "@/app/api/admin/schedules/route";
import { PATCH as patchTierRoute } from "@/app/api/admin/tiers/[id]/route";
import { GET as getTiersRoute, POST as postTiersRoute } from "@/app/api/admin/tiers/route";
import { GET as getAuthMeRoute } from "@/app/api/auth/me/route";

let t: TestDb;
let db: Db;
let opsAdmin: SessionUser;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;

  const [adminRow] = await db
    .insert(schema.users)
    .values({
      email: "ops-admin@indonesiaepic.test",
      fullName: "Ops Admin",
      role: "ops_admin",
      isActive: true,
    })
    .returning();

  opsAdmin = {
    id: adminRow!.id,
    email: adminRow!.email,
    fullName: adminRow!.fullName,
    role: adminRow!.role,
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
  };
});

afterEach(() => {
  authService.setSessionResolverForTests(null);
  vi.restoreAllMocks();
});

afterAll(async () => t?.close());

async function expectDomainErr(
  promise: Promise<unknown>,
  code: Parameters<typeof isDomainError>[1],
) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isDomainError(err, code), `expected DomainError ${code}, got ${String(err)}`).toBe(true);
}

describe("Session User Resolution (ADR-02)", () => {
  it("resolves users by auth.users.id and backfills email_verified_at", async () => {
    const customer = await insertCustomer(db);
    expect(customer.emailVerifiedAt).toBeNull();

    const resolved = await authService.resolveSessionUserByAuthId(
      db,
      customer.id,
      "2026-12-14T04:00:00.000Z",
    );
    expect(resolved?.id).toBe(customer.id);
    expect(resolved?.emailVerifiedAt?.toISOString()).toBe("2026-12-14T04:00:00.000Z");

    const unknown = await authService.resolveSessionUserByAuthId(
      db,
      "00000000-0000-4000-8000-000000000000",
    );
    expect(unknown).toBeNull();
  });
});

describe("Admin Authorization Matrix (Phase 3 Acceptance Criterion 1)", () => {
  it("blocks unauthenticated, customer, partner agency, and inactive admin actors across all services", async () => {
    const customerRow = await insertCustomer(db);
    const { agent } = await insertAgencyWithAgent(db);

    const customerActor: SessionUser = {
      id: customerRow.id,
      email: customerRow.email,
      fullName: customerRow.fullName,
      role: "customer",
      partnerAgencyId: null,
      isActive: true,
      emailVerifiedAt: null,
    };
    const partnerActor: SessionUser = {
      id: agent.id,
      email: agent.email,
      fullName: agent.fullName,
      role: "agency_agent",
      partnerAgencyId: agent.partnerAgencyId,
      isActive: true,
      emailVerifiedAt: new Date(),
    };
    const inactiveAdmin: SessionUser = { ...opsAdmin, isActive: false };

    await expectDomainErr(listAdminSchedules(db, null), "UNAUTHORIZED");
    await expectDomainErr(listAdminPartnerTiers(db, null), "UNAUTHORIZED");

    for (const forbiddenActor of [customerActor, partnerActor, inactiveAdmin]) {
      await expectDomainErr(listAdminSchedules(db, forbiddenActor), "FORBIDDEN");
      await expectDomainErr(createAdminSchedule(db, forbiddenActor, {}), "FORBIDDEN");
      await expectDomainErr(
        updateAdminSchedule(db, forbiddenActor, "00000000-0000-4000-8000-000000000000", { capacity: 10 }),
        "FORBIDDEN",
      );
      await expectDomainErr(listAdminPartnerTiers(db, forbiddenActor), "FORBIDDEN");
      await expectDomainErr(createAdminPartnerTier(db, forbiddenActor, {}), "FORBIDDEN");
      await expectDomainErr(
        updateAdminPartnerTier(db, forbiddenActor, "00000000-0000-4000-8000-000000000000", { isActive: false }),
        "FORBIDDEN",
      );
      await expectDomainErr(getAdminOverviewStats(db, forbiddenActor), "FORBIDDEN");
    }
  });

  it("returns 401 and 403 JSON with Cache-Control: no-store on all /api/admin/* endpoints", async () => {
    // 1. Unauthenticated -> 401
    authService.setSessionResolverForTests(async () => null);

    const unauthResponses = await Promise.all([
      getSchedulesRoute(),
      postSchedulesRoute(new NextRequest("http://admin.localhost:3000/api/admin/schedules", { method: "POST", body: "{}" })),
      patchScheduleRoute(
        new NextRequest("http://admin.localhost:3000/api/admin/schedules/00000000-0000-4000-8000-000000000000", { method: "PATCH", body: "{}" }),
        { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) },
      ),
      getTiersRoute(),
      postTiersRoute(new NextRequest("http://admin.localhost:3000/api/admin/tiers", { method: "POST", body: "{}" })),
      patchTierRoute(
        new NextRequest("http://admin.localhost:3000/api/admin/tiers/00000000-0000-4000-8000-000000000000", { method: "PATCH", body: "{}" }),
        { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) },
      ),
    ]);
    for (const res of unauthResponses) {
      expect(res.status).toBe(401);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }

    // 2. Non-admin customer -> 403 (while /api/auth/me returns 200 with customer role)
    authService.setSessionResolverForTests(async () => ({
      id: "33333333-3333-4333-8333-333333333333",
      email: "traveler@example.test",
      fullName: "Traveler",
      role: "customer",
      partnerAgencyId: null,
      isActive: true,
      emailVerifiedAt: new Date(),
    }));

    const meRes = await getAuthMeRoute();
    expect(meRes.status).toBe(200);
    await expect(meRes.json()).resolves.toMatchObject({ user: { role: "customer" } });

    const forbiddenResponses = await Promise.all([
      getSchedulesRoute(),
      postSchedulesRoute(new NextRequest("http://admin.localhost:3000/api/admin/schedules", { method: "POST", body: "{}" })),
      patchScheduleRoute(
        new NextRequest("http://admin.localhost:3000/api/admin/schedules/00000000-0000-4000-8000-000000000000", { method: "PATCH", body: "{}" }),
        { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) },
      ),
      getTiersRoute(),
      postTiersRoute(new NextRequest("http://admin.localhost:3000/api/admin/tiers", { method: "POST", body: "{}" })),
      patchTierRoute(
        new NextRequest("http://admin.localhost:3000/api/admin/tiers/00000000-0000-4000-8000-000000000000", { method: "PATCH", body: "{}" }),
        { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) },
      ),
    ]);
    for (const res of forbiddenResponses) {
      expect(res.status).toBe(403);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});

describe("Admin Schedule Management, Capacity Floor & Audit Logs (FR-03)", () => {
  it("creates schedules for published WordPress packages, blocks unpublished packages, and writes audit_logs", async () => {
    // Draft WordPress package #998 must be rejected (BR-1)
    await expectDomainErr(
      createAdminSchedule(db, opsAdmin, {
        wpPackageId: "998",
        departureDate: "2027-08-01",
        returnDate: "2027-08-03",
        bookingCutoffAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        capacity: 12,
        publicPriceAdult: 3_000_000,
        publicPriceChild: 2_000_000,
      }),
      "PACKAGE_NOT_PUBLISHED",
    );

    const created = await createAdminSchedule(db, opsAdmin, {
      wpPackageId: "101",
      departureDate: "2027-08-10",
      returnDate: "2027-08-12",
      bookingCutoffAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      capacity: 8,
      publicPriceAdult: 2_800_000,
      publicPriceChild: 1_900_000,
      reason: "Initial August release",
    });

    expect(created.packageSlug).toBe("bromo-sunrise");
    expect(created.availableSlots).toBe(8);
    expect(created.isFull).toBe(false);

    const createAudits = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, created.id));
    expect(createAudits).toHaveLength(1);
    expect(createAudits[0]).toMatchObject({
      actorUserId: opsAdmin.id,
      action: "schedule.create",
      entityType: "tour_schedule",
      beforeData: null,
      reason: "Initial August release",
    });
  });

  it("prevents lowering capacity below reserved_slots and audits valid updates (Phase 3 Acceptance Criteria 2 & 3)", async () => {
    const schedule = await createAdminSchedule(db, opsAdmin, {
      wpPackageId: "102",
      departureDate: "2027-09-01",
      returnDate: "2027-09-04",
      bookingCutoffAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
      capacity: 6,
      publicPriceAdult: 7_500_000,
      publicPriceChild: 5_500_000,
    });

    // Reserve 4 seats from the shared pool
    await createBooking(
      db,
      {
        actor: { channel: "b2c_guest" },
        request: bookingRequest(schedule.id, 3, 1),
        packageTitle: schedule.packageTitle,
      },
      testPolicy,
    );

    // Attempt to lower capacity to 3 (< 4 reserved_slots) -> must reject with CAPACITY_BELOW_RESERVED
    await expectDomainErr(
      updateAdminSchedule(db, opsAdmin, schedule.id, {
        capacity: 3,
        reason: "Smaller boat",
      }),
      "CAPACITY_BELOW_RESERVED",
    );

    // Verify capacity stayed 6 and no spurious schedule.update audit log was inserted
    const auditsAfterReject = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, schedule.id));
    expect(auditsAfterReject.map((a) => a.action)).toEqual(["schedule.create"]);

    // Lowering capacity to 4 (== 4 reserved_slots) is valid and marks schedule full
    const updated = await updateAdminSchedule(db, opsAdmin, schedule.id, {
      capacity: 4,
      publicPriceAdult: 7_800_000,
      reason: "Adjusted vessel cabin count",
    });
    expect(updated.capacity).toBe(4);
    expect(updated.reservedSlots).toBe(4);
    expect(updated.availableSlots).toBe(0);
    expect(updated.isFull).toBe(true);

    const auditsAfterSuccess = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, schedule.id));
    expect(auditsAfterSuccess).toHaveLength(2);
    const updateAudit = auditsAfterSuccess.find((a) => a.action === "schedule.update")!;
    expect(updateAudit.beforeData).toMatchObject({ capacity: 6, publicPriceAdult: 7_500_000 });
    expect(updateAudit.afterData).toMatchObject({ capacity: 4, publicPriceAdult: 7_800_000 });
    expect(updateAudit.reason).toBe("Adjusted vessel cabin count");
  });
});

describe("Admin Partner Tier Management & Overview (FR-04)", () => {
  it("creates and updates partner tiers with duplicate protection and audit_logs", async () => {
    const created = await createAdminPartnerTier(db, opsAdmin, {
      name: "Strategic",
      defaultDiscountPercent: 22.5,
      description: "Key national wholesalers",
      reason: "Q4 commercial tier rollout",
    });
    expect(created.name).toBe("Strategic");
    expect(created.defaultDiscountPercent).toBe(22.5);

    // Duplicate name rejected with DUPLICATE_TIER_NAME
    await expectDomainErr(
      createAdminPartnerTier(db, opsAdmin, {
        name: "Strategic",
        defaultDiscountPercent: 10,
      }),
      "DUPLICATE_TIER_NAME",
    );

    const updated = await updateAdminPartnerTier(db, opsAdmin, created.id, {
      defaultDiscountPercent: 25,
      isActive: false,
      reason: "Annual rate review",
    });
    expect(updated.defaultDiscountPercent).toBe(25);
    expect(updated.isActive).toBe(false);

    const tierAudits = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, created.id));
    expect(tierAudits.map((a) => a.action)).toEqual([
      "partner_tier.create",
      "partner_tier.update",
    ]);

    const overview = await getAdminOverviewStats(db, opsAdmin);
    expect(overview.totalSchedules).toBeGreaterThanOrEqual(2);
    expect(overview.totalActiveReserved).toBeGreaterThanOrEqual(4);
    expect(overview.recentAuditEntries[0]?.actorEmail).toBe(opsAdmin.email);
  });
});
