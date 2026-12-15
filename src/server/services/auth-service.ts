import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { assertAdmin, assertAuthenticated, assertPartnerStaff } from "@/server/auth/rbac";
import { createSupabaseServerClient, isSupabaseAuthConfigured } from "@/server/auth/supabase-server";
import type { AdminActor, PartnerActor, SessionUser } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { partnerAgencies, users } from "@/server/db/schema";
import { pgErrorInfo, type Db } from "@/server/db/types";
import { DomainError } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";

export const loginRequestSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(255)),
    password: z.string().min(8).max(256),
    portalScope: z.enum(["b2c", "partner", "admin"]).default("b2c"),
  })
  .strict();

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/**
 * Loads the application `users` record corresponding to `auth.users.id` (`ADR-02`).
 * Optionally backfills `email_verified_at` when Supabase confirms email ownership.
 */
export async function resolveSessionUserByAuthId(
  db: Db,
  authUserId: string,
  authEmailConfirmedAt?: string | null,
): Promise<SessionUser | null> {
  const rows = await db.select().from(users).where(eq(users.id, authUserId));
  const row = rows[0];
  if (!row) return null;

  let emailVerifiedAt = row.emailVerifiedAt;
  if (!emailVerifiedAt && authEmailConfirmedAt) {
    const confirmedDate = new Date(authEmailConfirmedAt);
    if (!Number.isNaN(confirmedDate.getTime())) {
      const [updated] = await db
        .update(users)
        .set({ emailVerifiedAt: confirmedDate })
        .where(eq(users.id, row.id))
        .returning({ emailVerifiedAt: users.emailVerifiedAt });
      emailVerifiedAt = updated?.emailVerifiedAt ?? confirmedDate;
    }
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    partnerAgencyId: row.partnerAgencyId,
    isActive: row.isActive,
    emailVerifiedAt,
  };
}

type SessionResolver = () => Promise<SessionUser | null>;
let testSessionResolver: SessionResolver | null = null;

/** Test seam allowing route/integration tests to control the resolved session across ESM modules. */
export function setSessionResolverForTests(resolver: SessionResolver | null): void {
  testSessionResolver = resolver;
}

/**
 * Resolves the currently signed-in `SessionUser` for Server Components and API Routes.
 * Returns `null` when unauthenticated or when Supabase/DB env is not yet configured.
 */
export async function getCurrentSessionUser(): Promise<SessionUser | null> {
  if (testSessionResolver) {
    return testSessionResolver();
  }
  if (!isSupabaseAuthConfigured() || !process.env.DATABASE_URL) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }

  return resolveSessionUserByAuthId(getDb(), data.user.id, data.user.email_confirmed_at);
}

export async function requireAuthenticatedActor(): Promise<SessionUser> {
  return assertAuthenticated(await getCurrentSessionUser());
}

export async function requireAdminActor(): Promise<AdminActor> {
  return assertAdmin(await getCurrentSessionUser());
}

export async function requirePartnerActor(): Promise<PartnerActor> {
  return assertPartnerStaff(await getCurrentSessionUser());
}

export type AuthIdentityCreator = (input: {
  email: string;
  password: string;
  fullName: string;
}) => Promise<{ authUserId: string; emailConfirmedAt: string | null }>;

let customIdentityCreatorForTests: AuthIdentityCreator | null = null;

export function setAuthIdentityCreatorForTests(creator: AuthIdentityCreator | null): void {
  customIdentityCreatorForTests = creator;
}

/**
 * Creates a Supabase Auth identity (`auth.users.id`) for onboarding/invitations (`ADR-02`).
 * Supports deterministic test injection and non-production local fallback when Supabase env is unset.
 */
export async function createAuthIdentity(input: {
  email: string;
  password: string;
  fullName: string;
}): Promise<{ authUserId: string; emailConfirmedAt: string | null }> {
  if (customIdentityCreatorForTests) {
    return customIdentityCreatorForTests(input);
  }

  if (!isSupabaseAuthConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      return { authUserId: randomUUID(), emailConfirmedAt: new Date().toISOString() };
    }
    throw new DomainError("AUTH_NOT_CONFIGURED", "Supabase Auth is not configured");
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { full_name: input.fullName } },
  });

  if (error || !data.user) {
    const msg = error?.message?.toLowerCase() ?? "";
    if (msg.includes("already") || msg.includes("registered")) {
      throw new DomainError("EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    logger.warn("auth.identity_create_failed", { message: error?.message });
    throw new DomainError("VALIDATION_FAILED", "Unable to create authentication identity");
  }

  return {
    authUserId: data.user.id,
    emailConfirmedAt: data.user.email_confirmed_at ?? null,
  };
}

/**
 * Authenticates via Supabase Auth and verifies portal scope & active status
 * against the application `users` table before keeping the host-scoped session.
 */
export async function signInWithEmailPassword(rawInput: unknown): Promise<SessionUser> {
  const input = loginRequestSchema.parse(rawInput);
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.user) {
    logger.warn("auth.login_failed", { portalScope: input.portalScope });
    throw new DomainError("INVALID_CREDENTIALS", "Invalid email or password");
  }

  const sessionUser = await resolveSessionUserByAuthId(
    getDb(),
    data.user.id,
    data.user.email_confirmed_at,
  );

  try {
    if (input.portalScope === "admin") {
      return assertAdmin(sessionUser);
    }
    if (input.portalScope === "partner") {
      const partnerUser = assertPartnerStaff(sessionUser);
      const [agency] = await getDb()
        .select({ status: partnerAgencies.status })
        .from(partnerAgencies)
        .where(eq(partnerAgencies.id, partnerUser.partnerAgencyId));
      if (!agency || agency.status === "pending_approval" || agency.status === "rejected") {
        throw new DomainError(
          "AGENCY_NOT_APPROVED",
          "Partner agency account is pending approval or inactive",
        );
      }
      return partnerUser;
    }
    return assertAuthenticated(sessionUser);
  } catch (err) {
    await supabase.auth.signOut();
    throw err;
  }
}

export const registerCustomerSchema = z
  .object({
    fullName: z.string().trim().min(1).max(255),
    email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(255)),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s\-()]{6,25}$/, "Invalid phone number")
      .optional()
      .nullable(),
    password: z.string().min(8).max(256),
  })
  .strict();

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;

/**
 * Registers a B2C `customer` via Supabase Auth and creates the paired `users` row (`ADR-02`, `FR-05`).
 */
export async function registerB2cCustomer(rawInput: unknown): Promise<{
  user: { id: string; email: string; fullName: string; emailVerified: boolean };
  requiresEmailConfirmation: boolean;
}> {
  const input = registerCustomerSchema.parse(rawInput);
  if (!process.env.DATABASE_URL) {
    throw new DomainError("DATABASE_NOT_CONFIGURED", "Database connection is not configured");
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName },
    },
  });

  if (error || !data.user) {
    const msg = error?.message?.toLowerCase() ?? "";
    if (msg.includes("already") || msg.includes("registered")) {
      throw new DomainError("EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    logger.warn("auth.register_failed", { message: error?.message });
    throw new DomainError("VALIDATION_FAILED", "Unable to complete registration");
  }

  const verifiedAt = data.user.email_confirmed_at ? new Date(data.user.email_confirmed_at) : null;

  try {
    await getDb().insert(users).values({
      id: data.user.id,
      email: input.email,
      fullName: input.fullName,
      phone: input.phone ?? null,
      role: "customer",
      isActive: true,
      emailVerifiedAt: verifiedAt && !Number.isNaN(verifiedAt.getTime()) ? verifiedAt : null,
    });
  } catch (err) {
    if (pgErrorInfo(err).code === "23505") {
      throw new DomainError("EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    throw err;
  }

  return {
    user: {
      id: data.user.id,
      email: input.email,
      fullName: input.fullName,
      emailVerified: Boolean(verifiedAt),
    },
    requiresEmailConfirmation: !data.session || !verifiedAt,
  };
}

export async function signOutCurrentSession(): Promise<void> {
  if (!isSupabaseAuthConfigured()) return;
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}
