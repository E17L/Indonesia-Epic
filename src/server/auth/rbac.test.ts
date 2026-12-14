import { describe, expect, it } from "vitest";
import {
  assertAdmin,
  assertAuthenticated,
  assertPartnerStaff,
  enforceHostScopedCookieOptions,
} from "@/server/auth/rbac";
import type { SessionUser } from "@/server/auth/types";
import { isDomainError } from "@/server/domain/errors";

function makeActor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "user@example.test",
    fullName: "Test User",
    role: "customer",
    partnerAgencyId: null,
    isActive: true,
    emailVerifiedAt: new Date(),
    ...overrides,
  };
}

describe("enforceHostScopedCookieOptions (ADR-05)", () => {
  it("strips cross-subdomain domain attributes and enforces httpOnly + lax + path=/", () => {
    const prodOpts = enforceHostScopedCookieOptions(
      { domain: ".indonesiaepic.com", maxAge: 3600, httpOnly: false, sameSite: "none" },
      true,
    );
    expect(prodOpts).toEqual({
      path: "/",
      maxAge: 3600,
      expires: undefined,
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      domain: undefined,
    });

    const devOpts = enforceHostScopedCookieOptions({ sameSite: "strict" }, false);
    expect(devOpts.secure).toBe(false);
    expect(devOpts.sameSite).toBe("strict");
    expect(devOpts.domain).toBeUndefined();
  });
});

describe("RBAC assertions", () => {
  it("rejects null sessions with UNAUTHORIZED and inactive users with FORBIDDEN", () => {
    expect(() => assertAuthenticated(null)).toThrowError();
    try {
      assertAuthenticated(null);
    } catch (e) {
      expect(isDomainError(e, "UNAUTHORIZED")).toBe(true);
    }

    try {
      assertAdmin(makeActor({ role: "super_admin", isActive: false }));
    } catch (e) {
      expect(isDomainError(e, "FORBIDDEN")).toBe(true);
    }
  });

  it("permits only active ops_admin and super_admin in assertAdmin", () => {
    expect(assertAdmin(makeActor({ role: "ops_admin" })).role).toBe("ops_admin");
    expect(assertAdmin(makeActor({ role: "super_admin" })).role).toBe("super_admin");

    for (const nonAdminRole of ["customer", "agency_admin", "agency_agent"] as const) {
      let caught: unknown;
      try {
        assertAdmin(
          makeActor({
            role: nonAdminRole,
            partnerAgencyId: nonAdminRole === "customer" ? null : "22222222-2222-4222-8222-222222222222",
          }),
        );
      } catch (e) {
        caught = e;
      }
      expect(isDomainError(caught, "FORBIDDEN")).toBe(true);
    }
  });

  it("permits only agency-bound agency_admin and agency_agent in assertPartnerStaff", () => {
    const agencyId = "22222222-2222-4222-8222-222222222222";
    expect(
      assertPartnerStaff(makeActor({ role: "agency_admin", partnerAgencyId: agencyId }))
        .partnerAgencyId,
    ).toBe(agencyId);

    let caught: unknown;
    try {
      assertPartnerStaff(makeActor({ role: "ops_admin" }));
    } catch (e) {
      caught = e;
    }
    expect(isDomainError(caught, "FORBIDDEN")).toBe(true);
  });
});
