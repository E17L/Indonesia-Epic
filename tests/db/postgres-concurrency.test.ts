import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { createBooking } from "@/server/services/booking-service";
import { findScheduleCapacityDrift } from "@/server/services/capacity-service";
import { bookingRequest, insertAgencyWithAgent, insertSchedule, testPolicy } from "../support/db";

const testDbUrl = process.env.TEST_DATABASE_URL;
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

/**
 * Optional multi-connection concurrency suite against a real PostgreSQL / Supabase
 * instance (ADR-11). Automatically enabled when `TEST_DATABASE_URL` is set.
 */
describe.skipIf(!testDbUrl)("Real PostgreSQL multi-connection concurrency", () => {
  let sqlClient: postgres.Sql;
  let db: Db;

  beforeAll(async () => {
    sqlClient = postgres(testDbUrl!, { max: 25, prepare: false });
    const raw = drizzle(sqlClient, { schema });
    await migrate(raw, { migrationsFolder });
    db = raw as unknown as Db;
  });

  afterAll(async () => {
    await sqlClient?.end({ timeout: 5 });
  });

  it("reserves exact capacity across 200 concurrent pooled connections", async () => {
    const schedule = await insertSchedule(db, { capacity: 10 });
    const { agency, agent } = await insertAgencyWithAgent(db, { tierName: "Silver" });

    const attempts = Array.from({ length: 200 }, (_, i) =>
      createBooking(
        db,
        {
          actor:
            i % 2 === 0
              ? { channel: "b2c_guest" }
              : { channel: "b2b_partner", userId: agent.id, partnerAgencyId: agency.id },
          request: bookingRequest(schedule.id, 1, 0),
          packageTitle: "Concurrency Stress Test",
        },
        testPolicy,
      ),
    );

    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    const [updated] = await db.select().from(schema.tourSchedules).where(eq(schema.tourSchedules.id, schedule.id));
    expect(updated!.reservedSlots).toBe(10);
    expect(await findScheduleCapacityDrift(db)).toEqual([]);
  });
});
