import type { UserRole } from "@/server/db/schema";

export const ADMIN_ROLES = ["ops_admin", "super_admin"] as const;
export const PARTNER_ROLES = ["agency_admin", "agency_agent"] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];
export type PartnerRole = (typeof PARTNER_ROLES)[number];

/**
 * Verified server-side user identity resolved from Supabase Auth (`auth.users.id`)
 * joined against the application `users` table (`ADR-02`).
 */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  partnerAgencyId: string | null;
  isActive: boolean;
  emailVerifiedAt: Date | null;
}

export interface AdminActor extends SessionUser {
  role: AdminRole;
  partnerAgencyId: null;
}

export interface PartnerActor extends SessionUser {
  role: PartnerRole;
  partnerAgencyId: string;
}
