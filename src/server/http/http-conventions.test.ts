import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DomainError } from "@/server/domain/errors";
import { toErrorResponse } from "@/server/http/api-response";
import { resolveHostRouting, type HostRoutingConfig } from "@/server/http/host-routing";
import { redactSensitive } from "@/server/observability/logger";

const prodHosts: HostRoutingConfig = {
  publicHost: "indonesiaepic.com",
  partnerHost: "partner.indonesiaepic.com",
  adminHost: "admin.indonesiaepic.com",
  allowDirectPortalPaths: false,
};

describe("resolveHostRouting (ADR-05 & R8)", () => {
  it("rewrites partner subdomain paths into /partner/* with private no-store", () => {
    expect(resolveHostRouting("partner.indonesiaepic.com", "/", prodHosts)).toEqual({
      action: "rewrite",
      pathname: "/partner",
      cachePrivateNoStore: true,
    });
    expect(resolveHostRouting("partner.indonesiaepic.com:443", "/bookings", prodHosts)).toEqual({
      action: "rewrite",
      pathname: "/partner/bookings",
      cachePrivateNoStore: true,
    });
  });

  it("rewrites admin subdomain paths into /admin/* with private no-store", () => {
    expect(resolveHostRouting("admin.indonesiaepic.com", "/schedules", prodHosts)).toEqual({
      action: "rewrite",
      pathname: "/admin/schedules",
      cachePrivateNoStore: true,
    });
  });

  it("does not rewrite /api/* on subdomains but still prevents shared caching", () => {
    expect(resolveHostRouting("partner.indonesiaepic.com", "/api/health", prodHosts)).toEqual({
      action: "next",
      cachePrivateNoStore: true,
    });
  });

  it("blocks /partner and /admin on the public host in production", () => {
    expect(resolveHostRouting("indonesiaepic.com", "/partner", prodHosts)).toEqual({
      action: "not_found",
      cachePrivateNoStore: true,
    });
    expect(resolveHostRouting("indonesiaepic.com", "/admin/users", prodHosts)).toEqual({
      action: "not_found",
      cachePrivateNoStore: true,
    });
    // Does not falsely match unrelated prefixes like /partnerships
    expect(resolveHostRouting("indonesiaepic.com", "/partnerships", prodHosts)).toEqual({
      action: "next",
      cachePrivateNoStore: false,
    });
  });

  it("allows /partner and /admin path access in local development (uncached)", () => {
    const devHosts: HostRoutingConfig = {
      publicHost: "localhost:3000",
      partnerHost: "partner.localhost:3000",
      adminHost: "admin.localhost:3000",
      allowDirectPortalPaths: true,
    };
    expect(resolveHostRouting("localhost:3000", "/partner", devHosts)).toEqual({
      action: "next",
      cachePrivateNoStore: true,
    });
    expect(resolveHostRouting("localhost:3000", "/", devHosts)).toEqual({
      action: "next",
      cachePrivateNoStore: false,
    });
  });
});

describe("redactSensitive (R12)", () => {
  it("redacts secrets, tokens, signatures and ID numbers recursively", () => {
    const cleaned = redactSensitive({
      bookingRef: "TRV-20261206-ABCDEF",
      dokuSecret: "top-secret",
      nested: {
        identityNumber: "3171234567890001",
        taxIdNpwp: "01.234.567.8-901.000",
        accessToken: "raw-token",
        contactName: "Budi",
      },
    });
    expect(cleaned).toEqual({
      bookingRef: "TRV-20261206-ABCDEF",
      dokuSecret: "[REDACTED]",
      nested: {
        identityNumber: "[REDACTED]",
        taxIdNpwp: "[REDACTED]",
        accessToken: "[REDACTED]",
        contactName: "Budi",
      },
    });
  });
});

describe("toErrorResponse", () => {
  it("formats Zod errors as 400 VALIDATION_FAILED", async () => {
    const schema = z.object({ adultCount: z.number().int().min(1) });
    const parsed = schema.safeParse({ adultCount: 0 });
    expect(parsed.success).toBe(false);
    const res = toErrorResponse(parsed.error!);
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    await expect(res.json()).resolves.toMatchObject({
      error: { code: "VALIDATION_FAILED", issues: [{ path: "adultCount" }] },
    });
  });

  it("maps DomainError codes to HTTP statuses and hides 5xx internal details", async () => {
    const conflict = toErrorResponse(new DomainError("CAPACITY_EXCEEDED_OR_UNAVAILABLE", "Sold out"));
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toEqual({
      error: { code: "CAPACITY_EXCEEDED_OR_UNAVAILABLE", message: "Sold out" },
    });

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const internal = toErrorResponse(new Error("SELECT * FROM secret_table failed"), "POST /api/bookings");
    spy.mockRestore();
    expect(internal.status).toBe(500);
    const body = await internal.json();
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("secret_table");
  });
});
