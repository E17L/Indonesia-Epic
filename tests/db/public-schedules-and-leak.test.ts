import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getPackageAvailability } from "@/app/api/packages/[slug]/availability/route";
import { GET as getSchedules } from "@/app/api/schedules/route";
import {
  listPublishedBlogPosts,
  listPublishedDestinations,
  listPublishedPackages,
} from "@/server/cms/wordpress-client";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { createBooking } from "@/server/services/booking-service";
import { listPublicSchedules } from "@/server/services/public-schedule-service";
import {
  bookingRequest,
  createTestDb,
  insertAgencyWithAgent,
  insertSchedule,
  testPolicy,
  type TestDb,
} from "../support/db";

const FORBIDDEN_B2B_KEYS = [
  "netPrice",
  "net_price",
  "netPriceAdult",
  "netPriceChild",
  "defaultDiscountPercent",
  "default_discount_percent",
  "partnerAgency",
  "partnerAgencyId",
  "partner_agency_id",
  "creditLimit",
  "credit_limit",
  "creditUsed",
  "credit_used",
  "schedulePartnerPrices",
  "appliedDiscountPercent",
];

let t: TestDb;
let db: Db;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});

afterAll(async () => t?.close());

describe("Public Schedule Availability & Zero B2B Leakage (FR-03, FR-04, NFR 4.2, R8)", () => {
  it("returns active pre-cutoff schedules ordered by departure date and derives isFull", async () => {
    const later = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      departureDate: "2027-06-15",
      returnDate: "2027-06-18",
      capacity: 6,
      publicPriceAdult: 8_500_000,
      publicPriceChild: 6_500_000,
    });
    const sooner = await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      departureDate: "2027-05-10",
      returnDate: "2027-05-13",
      capacity: 2,
      publicPriceAdult: 8_200_000,
      publicPriceChild: 6_200_000,
    });
    // Inactive & past-cutoff schedules must be excluded
    await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      status: "inactive",
    });
    await insertSchedule(db, {
      wpPackageId: "102",
      packageSlug: "komodo-phinisi-sailing",
      bookingCutoffAt: new Date(Date.now() - 60_000),
    });

    // Reserve all 2 seats on `sooner` so it becomes full
    await createBooking(
      db,
      { actor: { channel: "b2c_guest" }, request: bookingRequest(sooner.id, 2, 0), packageTitle: "Komodo" },
      testPolicy,
    );

    const publicList = await listPublicSchedules(db, { wpPackageId: "102" });
    expect(publicList.map((s) => s.id)).toEqual([sooner.id, later.id]);
    expect(publicList[0]).toMatchObject({
      availableSlots: 0,
      isFull: true,
      publicPriceAdult: 8_200_000,
    });
    expect(publicList[1]).toMatchObject({
      availableSlots: 6,
      isFull: false,
      publicPriceAdult: 8_500_000,
    });
  });

  it("never leaks B2B net prices, overrides, or agency/tier fields in public DTOs or CMS payloads", async () => {
    const CANARY_ADULT = 777_777;
    const CANARY_CHILD = 666_666;

    const schedule = await insertSchedule(db, {
      wpPackageId: "103",
      packageSlug: "ubud-nusa-penida-escape",
      publicPriceAdult: 4_500_000,
      publicPriceChild: 3_200_000,
    });
    const { agency, tier } = await insertAgencyWithAgent(db, { tierName: "Gold" });

    await db.insert(schema.schedulePartnerPrices).values([
      {
        scheduleId: schedule.id,
        partnerAgencyId: agency.id,
        netPriceAdult: CANARY_ADULT,
        netPriceChild: CANARY_CHILD,
      },
      {
        scheduleId: schedule.id,
        tierId: tier.id,
        netPriceAdult: CANARY_ADULT + 11_111,
        netPriceChild: CANARY_CHILD + 11_111,
      },
    ]);

    const [schedulesPayload, enPkgs, idPkgs, enDests, enPosts] = await Promise.all([
      listPublicSchedules(db, { wpPackageId: "103" }),
      listPublishedPackages("en"),
      listPublishedPackages("id"),
      listPublishedDestinations("en"),
      listPublishedBlogPosts("en"),
    ]);

    const serialized = JSON.stringify({ schedulesPayload, enPkgs, idPkgs, enDests, enPosts });
    expect(serialized).not.toContain(String(CANARY_ADULT));
    expect(serialized).not.toContain(String(CANARY_CHILD));
    expect(serialized).not.toContain(String(CANARY_ADULT + 11_111));
    for (const forbidden of FORBIDDEN_B2B_KEYS) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("enforces no-store headers and BR-1 unpublished filtering on public availability routes", async () => {
    const draftSchedulesRes = await getSchedules(
      new NextRequest("http://localhost:3000/api/schedules?packageId=998"),
    );
    expect(draftSchedulesRes.status).toBe(200);
    expect(draftSchedulesRes.headers.get("Cache-Control")).toBe("no-store");
    await expect(draftSchedulesRes.json()).resolves.toEqual({ schedules: [] });

    const draftSlugRes = await getPackageAvailability(
      new NextRequest("http://localhost:3000/api/packages/unpublished-draft-expedition/availability"),
      { params: Promise.resolve({ slug: "unpublished-draft-expedition" }) },
    );
    expect(draftSlugRes.status).toBe(404);
    expect(draftSlugRes.headers.get("Cache-Control")).toBe("no-store");

    const publishedSlugRes = await getPackageAvailability(
      new NextRequest("http://localhost:3000/api/packages/bromo-sunrise/availability"),
      { params: Promise.resolve({ slug: "bromo-sunrise" }) },
    );
    expect(publishedSlugRes.status).toBe(200);
    expect(publishedSlugRes.headers.get("Cache-Control")).toBe("no-store");
    const body = await publishedSlugRes.json();
    expect(body).toMatchObject({ packageId: "101", slug: "bromo-sunrise", schedules: [] });
  });
});
