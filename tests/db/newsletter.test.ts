import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { setMailingListSyncForTests } from "@/server/email/resend-client";
import { subscribeToNewsletter } from "@/server/services/newsletter-service";
import { createTestDb, type TestDb } from "../support/db";

let t: TestDb;
let db: Db;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});

afterEach(() => {
  setMailingListSyncForTests(null);
});

afterAll(async () => {
  await t.close();
});

describe("Newsletter mailing list subscription", () => {
  it("persists subscriber, syncs to mailing list provider, and deduplicates case-insensitively", async () => {
    const syncedCalls: Array<{ email: string; locale: string; source: string }> = [];
    setMailingListSyncForTests(async (input) => {
      syncedCalls.push(input);
      return { contactId: "resend-contact-001" };
    });

    const first = await subscribeToNewsletter(
      db,
      { email: "Traveler@IndonesiaEpic.Test", locale: "en", source: "storefront_home" },
      { clientIp: "198.51.100.10" },
    );

    expect(first).toEqual({
      subscribed: true,
      alreadySubscribed: false,
      syncedProvider: "resend",
    });
    expect(syncedCalls).toHaveLength(1);
    expect(syncedCalls[0]?.email).toBe("traveler@indonesiaepic.test");

    // Re-subscribing with different casing and locale updates idempotently
    const second = await subscribeToNewsletter(
      db,
      { email: "traveler@indonesiaepic.test", locale: "id", source: "storefront_blog" },
      { clientIp: "198.51.100.11" },
    );

    expect(second).toEqual({
      subscribed: true,
      alreadySubscribed: true,
      syncedProvider: "resend",
    });

    const rows = await db
      .select()
      .from(schema.newsletterSubscribers)
      .where(eq(schema.newsletterSubscribers.email, "traveler@indonesiaepic.test"));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.locale).toBe("id");
    expect(rows[0]?.source).toBe("storefront_blog");
    expect(rows[0]?.status).toBe("subscribed");
    expect(rows[0]?.providerContactId).toBe("resend-contact-001");
  });

  it("silently discards honeypot bot submissions without persisting or syncing", async () => {
    let called = false;
    setMailingListSyncForTests(async () => {
      called = true;
      return { contactId: "should-not-run" };
    });

    const res = await subscribeToNewsletter(
      db,
      {
        email: "bot@spam.test",
        locale: "en",
        source: "storefront_home",
        companyWebsite: "https://spam.example",
      },
      { clientIp: "198.51.100.12" },
    );

    expect(res.subscribed).toBe(true);
    expect(res.syncedProvider).toBe("none");
    expect(called).toBe(false);

    const rows = await db
      .select()
      .from(schema.newsletterSubscribers)
      .where(eq(schema.newsletterSubscribers.email, "bot@spam.test"));
    expect(rows).toHaveLength(0);
  });

  it("rejects malformed email addresses via Zod validation", async () => {
    await expect(
      subscribeToNewsletter(
        db,
        { email: "not-an-email", locale: "en", source: "storefront_home" },
        { clientIp: "198.51.100.13" },
      ),
    ).rejects.toThrow();
  });
});
