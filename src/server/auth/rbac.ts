import { DomainError } from "@/server/domain/errors";
import type { UserRole } from "@/server/db/schema";
import {
  ADMIN_ROLES,
  PARTNER_ROLES,
  type AdminActor,
  type PartnerActor,
  type SessionUser,
} from "./types";

export function assertAuthenticated(actor: SessionUser | null | undefined): SessionUser {
  if (!actor) {
    throw new DomainError("UNAUTHORIZED", "Authentication is required");
  }
  if (!actor.isActive) {
    throw new DomainError("FORBIDDEN", "Account is deactivated");
  }
  return actor;
}

export function assertRole<R extends UserRole>(
  actor: SessionUser | null | undefined,
  allowedRoles: readonly R[],
): SessionUser & { role: R } {
  const user = assertAuthenticated(actor);
  if (!(allowedRoles as readonly UserRole[]).includes(user.role)) {
    throw new DomainError("FORBIDDEN", "Insufficient permissions for this resource");
  }
  return user as SessionUser & { role: R };
}

export function assertAdmin(actor: SessionUser | null | undefined): AdminActor {
  const user = assertRole(actor, ADMIN_ROLES);
  return { ...user, partnerAgencyId: null };
}

export function assertPartnerStaff(actor: SessionUser | null | undefined): PartnerActor {
  const user = assertRole(actor, PARTNER_ROLES);
  if (!user.partnerAgencyId) {
    throw new DomainError("FORBIDDEN", "Partner account is not bound to an agency");
  }
  return { ...user, partnerAgencyId: user.partnerAgencyId };
}

export interface HostScopedCookieOptions {
  path?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  domain?: undefined;
}

/**
 * Enforces host-only cookies (`domain: undefined`) per `ADR-05` so session cookies
 * on `admin.<domain>`, `partner.<domain>`, and `<domain>` are strictly isolated.
 */
export function enforceHostScopedCookieOptions(
  incoming?: Record<string, unknown>,
  isProduction: boolean = process.env.NODE_ENV === "production",
): HostScopedCookieOptions {
  const maxAge = typeof incoming?.maxAge === "number" ? incoming.maxAge : undefined;
  const expires = incoming?.expires instanceof Date ? incoming.expires : undefined;
  const sameSite =
    incoming?.sameSite === "strict" || incoming?.sameSite === "lax" ? incoming.sameSite : "lax";

  return {
    path: "/",
    maxAge,
    expires,
    httpOnly: true,
    sameSite,
    secure: isProduction,
    // Deliberately strip any `domain` attribute so browsers keep the cookie host-only.
    domain: undefined,
  };
}
