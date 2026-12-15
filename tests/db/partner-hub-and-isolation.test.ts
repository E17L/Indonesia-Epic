import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "@/server/auth/types";
import { resetServerEnvCache } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { isDomainError } from "@/server/domain/errors";
import {
  setEmailTransportForTests,
  type OutboundEmailMessage,
} from "@/server/email/resend-client";
import { setDokuGatewayForTests, type DokuCreateInvoiceInput } from "@/server/payments/doku-client";
import { resetInMemoryRateLimits } from "@/server/security/rate-limiter";
import { setTurnstileVerifierForTests } from "@/server/security/turnstile";
import {
  listAdminPartnerAgencies,
  reviewAdminPartnerAgency,
} from "@/server/services/admin-partner-service";
import { setAuthIdentityCreatorForTests } from "@/server/services/auth-service";
import {
  acceptPartnerStaffInvitation,
  createPartnerHubBooking,
  getPartnerAgencyBookingDetail,
  invitePartnerStaffMember,
  listPartnerAgencyBookings,
  listPartnerCatalogSchedules,
  listPartnerTeam,
  registerPartnerAgency,
  revokePartnerStaffInvitation,
  setPartnerSubUserActiveStatus,
} from "@/server/services/partner-hub-service";
import {
  createTestDb,
  insertSchedule,
  tierByName,
  type TestDb,
} from "../support/db";

let t: TestDb;
let db: Db;
let opsAdmin: SessionUser;
let sentEmails: OutboundEmailMessage[] = [];
let dokuCalls: DokuCreateInvoiceInput[] = [];
let msgSeq = 0;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;

  const [adminRow] = await db
    .insert(schema.users)
    .values({
      email: "ops-p6@indonesiaepic.test",
      fullName: "Ops Admin P6",
      role: "ops_admin",
      isActive: true,
    })
    .returning();

  opsAdmin = {
    id: adminRow!.id,
    email: adminRow!.email,
    fullName: adminRow!.fullName,
    role: "ops_admin",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
  };
});

beforeEach(() => {
  sentEmails = [];
  dokuCalls = [];
  resetServerEnvCache();
  resetInMemoryRateLimits();

  setTurnstileVerifierForTests(async () => true);
  setAuthIdentityCreatorForTests(async () => ({
    authUserId: randomUUID(),
    emailConfirmedAt: new Date().toISOString(),
  }));
  setDokuGatewayForTests(async (input) => {
    dokuCalls.push(input);
    return {
      paymentUrl: `https://checkout-sandbox.doku.com/pay/${input.invoiceNumber}`,
      providerReference: `DOKU-${input.invoiceNumber}`,
    };
  });
  setEmailTransportForTests(async (msg) => {
    sentEmails.push(msg);
    return { providerMessageId: `re_p6_${++msgSeq}` };
  });
});

afterEach(() => {
  setTurnstileVerifierForTests(null);
  setAuthIdentityCreatorForTests(null);
  setDokuGatewayForTests(null);
  setEmailTransportForTests(null);
  resetServerEnvCache();
  resetInMemoryRateLimits();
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

async function sessionForUserEmail(email: string): Promise<SessionUser> {
  const [row] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email.toLowerCase()));
  return {
    id: row!.id,
    email: row!.email,
    fullName: row!.fullName,
    role: row!.role,
    partnerAgencyId: row!.partnerAgencyId,
    isActive: row!.isActive,
    emailVerifiedAt: row!.emailVerifiedAt,
  };
}

function extractInviteTokenFromEmail(text: string): string {
  const m = text.match(/\/partner\/accept-invite\/([A-Za-z0-9_-]+)/);
  if (!m?.[1]) throw new Error(`No invitation link in email: ${text}`);
  return m[1];
}

describe("Partner Onboarding, Admin Approval Queue & Status Gates (FR-08, BR-4, Criterion 2)", () => {
  it("blocks pending_approval and rejected agencies, unlocks approved agencies, and restricts suspended agencies to read-only", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      capacity: 10,
      publicPriceAdult: 1_234_500,
      publicPriceChild: 999_999,
    });

    // 1. Self-service B2B application -> pending_approval
    const reg = await registerPartnerAgency(
      db,
      {
        companyName: "Nusantara Holidays",
        legalBusinessName: "PT Nusantara Wisata Jaya",
        taxIdNpwp: "01.234.567.8-901.000",
        businessLicenseNumber: "NIB-2026-0091",
        contactEmail: "finance@nusantara.test",
        contactPhone: "+62 811-0000-1111",
        address: "Jl. Sudirman 10, Jakarta",
        adminFullName: "Hendra Kusuma",
        adminEmail: "hendra@nusantara.test",
        password: "Password123!",
      },
      { clientIp: "198.51.100.101" },
    );
    expect(reg.status).toBe("pending_approval");
    expect(sentEmails.some((e) => e.to === "finance@nusantara.test")).toBe(true);

    const agencyAdmin = await sessionForUserEmail("hendra@nusantara.test");

    // Non-admin cannot access admin partner queue
    await expectDomainErr(listAdminPartnerAgencies(db, agencyAdmin), "FORBIDDEN");

    // Pending agency is strictly blocked from Partner Hub
    await expectDomainErr(listPartnerCatalogSchedules(db, agencyAdmin), "AGENCY_NOT_APPROVED");
    await expectDomainErr(listPartnerAgencyBookings(db, agencyAdmin), "AGENCY_NOT_APPROVED");

    // 2. Admin rejects first -> still blocked
    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "rejected",
      reason: "Missing NIB scan",
    });
    await expectDomainErr(listPartnerCatalogSchedules(db, agencyAdmin), "AGENCY_NOT_APPROVED");

    // 3. Admin approves and assigns Silver tier (15% discount)
    const silverTier = await tierByName(db, "Silver");
    const approved = await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "approved",
      tierId: silverTier.id,
      reason: "Verified NIB & NPWP documents",
    });
    expect(approved.status).toBe("approved");
    expect(approved.tierName).toBe("Silver");

    // Approved agency sees Silver net rate rounded half-up to nearest Rp 1,000
    const catalog = await listPartnerCatalogSchedules(db, agencyAdmin);
    const targetSched = catalog.schedules.find((s) => s.id === schedule.id)!;
    expect(targetSched.netPriceAdult).toBe(1_049_000); // 1,234,500 * 0.85 = 1,049,325 -> 1,049,000
    expect(targetSched.netPriceChild).toBe(850_000); // 999,999 * 0.85 = 849,999.15 -> 850,000
    expect(targetSched.marginAdult).toBe(1_234_500 - 1_049_000);

    // Create a booking while approved
    const createdBooking = await createPartnerHubBooking(
      db,
      agencyAdmin,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        contact: {
          name: "End Client One",
          email: "client-one-never-email@example.test",
          phone: "+628122223333",
        },
        participants: [{ fullName: "End Client One", participantType: "adult" }],
        paymentMethod: "bank_transfer_manual",
        agencyBookingRef: "NUS-001",
      },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );

    // 4. Admin suspends agency -> new bookings & invites blocked, historical read retained!
    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "suspended",
      reason: "Compliance review",
    });

    await expectDomainErr(
      createPartnerHubBooking(
        db,
        agencyAdmin,
        {
          scheduleId: schedule.id,
          adultCount: 1,
          childCount: 0,
          contact: {
            name: "End Client Two",
            email: "client-two@example.test",
            phone: "+628122224444",
          },
          participants: [{ fullName: "End Client Two", participantType: "adult" }],
          paymentMethod: "doku",
        },
        { partnerOrigin: "https://partner.indonesiaepic.test" },
      ),
      "AGENCY_SUSPENDED",
    );

    await expectDomainErr(
      invitePartnerStaffMember(
        db,
        agencyAdmin,
        { email: "new-staff@nusantara.test", role: "agency_agent" },
        { partnerOrigin: "https://partner.indonesiaepic.test" },
      ),
      "AGENCY_SUSPENDED",
    );

    // Read access to existing bookings & detail STILL works while suspended (BR-4)
    const historyWhileSuspended = await listPartnerAgencyBookings(db, agencyAdmin);
    expect(historyWhileSuspended.bookings).toHaveLength(1);
    const detailWhileSuspended = await getPartnerAgencyBookingDetail(
      db,
      agencyAdmin,
      createdBooking.bookingId,
    );
    expect(detailWhileSuspended.bookingReference).toBe(createdBooking.bookingReference);
  });
});

describe("Sub-Users, Zero-Raw-Token Invites, Deactivation & Partner-Only Emails (FR-10, FR-11, Criteria 3 & 4)", () => {
  it("supports hashed sub-user invitations, agency-wide history, immediate sub-user deactivation, and zero emails to end travelers", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      capacity: 12,
      publicPriceAdult: 4_000_000,
      publicPriceChild: 3_000_000,
    });

    const reg = await registerPartnerAgency(
      db,
      {
        companyName: "Garuda Trails",
        contactEmail: "ops@garudatrails.test",
        contactPhone: "+62813000999",
        adminFullName: "Dewi Lestari",
        adminEmail: "dewi@garudatrails.test",
        password: "Password123!",
      },
      { clientIp: "198.51.100.102" },
    );
    const goldTier = await tierByName(db, "Gold");
    await reviewAdminPartnerAgency(db, opsAdmin, reg.agencyId, {
      status: "approved",
      tierId: goldTier.id,
      reason: "Approved Gold partner",
    });

    const dewiAdmin = await sessionForUserEmail("dewi@garudatrails.test");

    // Dewi (agency_admin) creates a booking first
    const adminBooking = await createPartnerHubBooking(
      db,
      dewiAdmin,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        contact: {
          name: "VIP Traveler A",
          email: "vip-a-never-email@example.test",
          phone: "+62817000111",
        },
        participants: [{ fullName: "VIP Traveler A", participantType: "adult" }],
        paymentMethod: "doku",
      },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );
    expect(adminBooking.paymentMethod).toBe("doku");
    expect(adminBooking.totalNetAmount).toBe(3_200_000); // 4,000,000 * 0.80
    // Verify DOKU received partner email, NOT end-traveler email!
    expect(dokuCalls[0]?.customerEmail).toBe("dewi@garudatrails.test");
    expect(dokuCalls[0]?.customerEmail).not.toBe("vip-a-never-email@example.test");

    // Dewi invites sub-user agent Bima
    sentEmails = [];
    await invitePartnerStaffMember(
      db,
      dewiAdmin,
      { email: "bima@garudatrails.test", role: "agency_agent" },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );

    expect(sentEmails).toHaveLength(1);
    const rawInviteToken = extractInviteTokenFromEmail(sentEmails[0]!.text);

    // Raw invite token MUST NOT appear anywhere in PostgreSQL
    const [invRows, outboxRows] = await Promise.all([
      db.select().from(schema.agencyInvitations),
      db.select().from(schema.emailOutbox),
    ]);
    expect(JSON.stringify({ invRows, outboxRows })).not.toContain(rawInviteToken);

    // Bima accepts the invitation
    await acceptPartnerStaffInvitation(db, {
      token: rawInviteToken,
      fullName: "Bima Pratama",
      phone: "+62813000888",
      password: "Password123!",
    });

    const bimaAgent = await sessionForUserEmail("bima@garudatrails.test");

    // Sub-agent cannot manage team / invite others
    await expectDomainErr(listPartnerTeam(db, bimaAgent), "FORBIDDEN");
    await expectDomainErr(
      invitePartnerStaffMember(
        db,
        bimaAgent,
        { email: "unauthorized@garudatrails.test", role: "agency_agent" },
        { partnerOrigin: "https://partner.indonesiaepic.test" },
      ),
      "FORBIDDEN",
    );

    // Sub-agent creates a manual bank transfer booking
    sentEmails = [];
    const agentBooking = await createPartnerHubBooking(
      db,
      bimaAgent,
      {
        scheduleId: schedule.id,
        adultCount: 2,
        childCount: 0,
        contact: {
          name: "End Traveler B",
          email: "traveler-b-never-receive@example.test",
          phone: "+62817000222",
        },
        participants: [
          { fullName: "End Traveler B1", participantType: "adult" },
          { fullName: "End Traveler B2", participantType: "adult" },
        ],
        paymentMethod: "bank_transfer_manual",
        agencyBookingRef: "GRD-77",
      },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );
    expect(agentBooking.paymentMethod).toBe("bank_transfer_manual");
    expect(agentBooking.invoiceNumber).toBe(`BT-${agentBooking.bookingReference}`);

    // Criterion 4 (B-09): Bank transfer email goes to Bima & agency ops email — NEVER end traveler!
    const recipients = sentEmails.map((m) => m.to);
    expect(recipients).toContain("bima@garudatrails.test");
    expect(recipients).toContain("ops@garudatrails.test");
    expect(recipients).not.toContain("traveler-b-never-receive@example.test");

    // DECISIONS.md A5: Sub-agent sees the ENTIRE agency's booking history (both Dewi's and Bima's)
    const agencyHistoryForAgent = await listPartnerAgencyBookings(db, bimaAgent);
    expect(agencyHistoryForAgent.bookings.map((b) => b.id).sort()).toEqual(
      [adminBooking.bookingId, agentBooking.bookingId].sort(),
    );

    // Criterion 3: Dewi deactivates Bima -> Bima is IMMEDIATELY blocked even with an existing active SessionUser object!
    await setPartnerSubUserActiveStatus(db, dewiAdmin, bimaAgent.id, {
      isActive: false,
      reason: "Left company",
    });

    await expectDomainErr(listPartnerCatalogSchedules(db, bimaAgent), "FORBIDDEN");
    await expectDomainErr(listPartnerAgencyBookings(db, bimaAgent), "FORBIDDEN");
    await expectDomainErr(
      createPartnerHubBooking(
        db,
        bimaAgent,
        {
          scheduleId: schedule.id,
          adultCount: 1,
          childCount: 0,
          contact: { name: "X", email: "x@example.test", phone: "+62811111" },
          participants: [{ fullName: "X", participantType: "adult" }],
          paymentMethod: "doku",
        },
        { partnerOrigin: "https://partner.indonesiaepic.test" },
      ),
      "FORBIDDEN",
    );
  });
});

describe("Cross-Tenant Authorization Matrix (ADR-02, Phase 6 Acceptance Criterion 1)", () => {
  it("prevents Agency A from reading or mutating any booking, sub-user, invitation, or contract override of Agency B", async () => {
    const schedule = await insertSchedule(db, {
      wpPackageId: "103",
      packageSlug: "ubud-nusa-penida-escape",
      capacity: 10,
      publicPriceAdult: 5_000_000,
      publicPriceChild: 3_500_000,
    });

    const regA = await registerPartnerAgency(
      db,
      {
        companyName: "Agency Alpha",
        contactEmail: "alpha@agency-a.test",
        contactPhone: "+6281100001",
        adminFullName: "Alpha Admin",
        adminEmail: "admin@agency-a.test",
        password: "Password123!",
      },
      { clientIp: "198.51.100.111" },
    );
    const regB = await registerPartnerAgency(
      db,
      {
        companyName: "Agency Bravo",
        contactEmail: "bravo@agency-b.test",
        contactPhone: "+6281100002",
        adminFullName: "Bravo Admin",
        adminEmail: "admin@agency-b.test",
        password: "Password123!",
      },
      { clientIp: "198.51.100.112" },
    );

    const bronzeTier = await tierByName(db, "Bronze"); // 10%
    await reviewAdminPartnerAgency(db, opsAdmin, regA.agencyId, {
      status: "approved",
      tierId: bronzeTier.id,
      reason: "Approved Alpha",
    });
    await reviewAdminPartnerAgency(db, opsAdmin, regB.agencyId, {
      status: "approved",
      tierId: bronzeTier.id,
      reason: "Approved Bravo",
    });

    const adminA = await sessionForUserEmail("admin@agency-a.test");
    const adminB = await sessionForUserEmail("admin@agency-b.test");

    // Negotiated custom contract price ONLY for Agency Alpha
    await db.insert(schema.schedulePartnerPrices).values({
      scheduleId: schedule.id,
      partnerAgencyId: regA.agencyId,
      netPriceAdult: 3_111_000,
      netPriceChild: 2_111_000,
    });

    // Agency Bravo MUST NOT see Agency Alpha's contract rate
    const bravoCatalog = await listPartnerCatalogSchedules(db, adminB);
    const bravoSched = bravoCatalog.schedules.find((s) => s.id === schedule.id)!;
    expect(bravoSched.netPriceAdult).toBe(4_500_000); // 10% Bronze discount, NOT 3,111,000!

    // Agency Bravo creates a booking and an open staff invitation
    const bravoBooking = await createPartnerHubBooking(
      db,
      adminB,
      {
        scheduleId: schedule.id,
        adultCount: 1,
        childCount: 0,
        contact: { name: "Bravo Client", email: "bc@example.test", phone: "+628190001" },
        participants: [{ fullName: "Bravo Client", participantType: "adult" }],
        paymentMethod: "bank_transfer_manual",
      },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );
    const bravoInvite = await invitePartnerStaffMember(
      db,
      adminB,
      { email: "staff@agency-b.test", role: "agency_agent" },
      { partnerOrigin: "https://partner.indonesiaepic.test" },
    );

    // 1. Agency Alpha listing bookings sees ZERO bookings from Agency Bravo
    const alphaList = await listPartnerAgencyBookings(db, adminA);
    expect(alphaList.bookings.find((b) => b.id === bravoBooking.bookingId)).toBeUndefined();

    // 2. Agency Alpha fetching Agency Bravo's booking detail by ID -> BOOKING_NOT_FOUND (404)
    await expectDomainErr(
      getPartnerAgencyBookingDetail(db, adminA, bravoBooking.bookingId),
      "BOOKING_NOT_FOUND",
    );

    // 3. Agency Alpha attempting to deactivate Agency Bravo's admin -> USER_NOT_FOUND (404)
    await expectDomainErr(
      setPartnerSubUserActiveStatus(db, adminA, adminB.id, { isActive: false }),
      "USER_NOT_FOUND",
    );

    // 4. Agency Alpha attempting to revoke Agency Bravo's invitation -> INVITATION_NOT_FOUND (404)
    await expectDomainErr(
      revokePartnerStaffInvitation(db, adminA, bravoInvite.id),
      "INVITATION_NOT_FOUND",
    );

    // 5. Client smuggling `partnerAgencyId` in booking payload -> rejected by Zod .strict()
    await expect(
      createPartnerHubBooking(
        db,
        adminB,
        {
          partnerAgencyId: regA.agencyId,
          scheduleId: schedule.id,
          adultCount: 1,
          childCount: 0,
          contact: { name: "Smuggle", email: "s@example.test", phone: "+628190002" },
          participants: [{ fullName: "Smuggle", participantType: "adult" }],
          paymentMethod: "doku",
        },
        { partnerOrigin: "https://partner.indonesiaepic.test" },
      ),
    ).rejects.toThrow();
  });
});
