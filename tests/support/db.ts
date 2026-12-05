import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import type { BookingRequest } from "@/server/domain/booking-schemas";
import type { BookingPolicy } from "@/server/services/booking-service";

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export interface TestDb {
  db: Db;
  client: PGlite;
  close: () => Promise<void>;
}

/** Fresh embedded Postgres with all migrations applied. */
export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return { db: db as unknown as Db, client, close: () => client.close() };
}

export const testPolicy: BookingPolicy = {
  holdMinutesDoku: 30,
  holdMinutesBankTransfer: 1440,
  roundingUnit: 1000,
  featureDp: false,
  featureB2bCredit: false,
};

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export async function insertSchedule(db: Db, overrides: Partial<typeof schema.tourSchedules.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.tourSchedules)
    .values({
      wpPackageId: "101",
      packageSlug: "bromo-sunrise",
      departureDate: "2027-03-01",
      returnDate: "2027-03-03",
      bookingCutoffAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      capacity: 10,
      publicPriceAdult: 2_000_000,
      publicPriceChild: 1_500_000,
      status: "active",
      ...overrides,
    })
    .returning();
  return row!;
}

export async function tierByName(db: Db, name: string) {
  const [tier] = await db.select().from(schema.partnerTiers).where(eq(schema.partnerTiers.name, name));
  return tier!;
}

export async function insertAgencyWithAgent(
  db: Db,
  opts: { tierName?: string; status?: (typeof schema.AGENCY_STATUSES)[number]; agentActive?: boolean } = {},
) {
  const tier = await tierByName(db, opts.tierName ?? "Silver");
  const [agency] = await db
    .insert(schema.partnerAgencies)
    .values({
      agencyCode: `AGN-${uniq()}`,
      companyName: "Mitra Travel",
      contactEmail: "finance@mitra.test",
      contactPhone: "+62811111111",
      tierId: tier.id,
      status: opts.status ?? "approved",
    })
    .returning();
  const [agent] = await db
    .insert(schema.users)
    .values({
      email: `agent-${uniq()}@mitra.test`,
      fullName: "Agent",
      role: "agency_agent",
      partnerAgencyId: agency!.id,
      isActive: opts.agentActive ?? true,
    })
    .returning();
  return { agency: agency!, agent: agent!, tier };
}

export async function insertCustomer(db: Db) {
  const [user] = await db
    .insert(schema.users)
    .values({ email: `cust-${uniq()}@example.test`, fullName: "Customer", role: "customer" })
    .returning();
  return user!;
}

export function bookingRequest(scheduleId: string, adults = 2, children = 1, extra: Partial<BookingRequest> = {}): BookingRequest {
  return {
    scheduleId,
    adultCount: adults,
    childCount: children,
    contact: { name: "Budi", email: "budi@example.com", phone: "+6281234567890" },
    participants: [
      ...Array.from({ length: adults }, (_, i) => ({ fullName: `Adult ${i + 1}`, participantType: "adult" as const })),
      ...Array.from({ length: children }, (_, i) => ({ fullName: `Child ${i + 1}`, participantType: "child" as const })),
    ],
    paymentMethod: "doku",
    paymentPlan: "full",
    ...extra,
  };
}
