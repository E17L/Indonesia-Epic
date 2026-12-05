import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import type { Db } from "./types";

declare global {
  var __dbClient: postgres.Sql | undefined;
}

let db: Db | undefined;

/**
 * Lazily-created server-side Drizzle client.
 * `prepare: false` is required for the Supabase transaction pooler (pgbouncer).
 */
export function getDb(): Db {
  if (db) return db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  const client = globalThis.__dbClient ?? postgres(url, { prepare: false, max: 10 });
  if (process.env.NODE_ENV !== "production") globalThis.__dbClient = client;
  db = drizzle(client, { schema }) as unknown as Db;
  return db;
}
