export interface HostRoutingConfig {
  publicHost: string;
  partnerHost: string;
  adminHost: string;
  /** True in local development so `/partner` and `/admin` work without subdomain DNS (ADR-05). */
  allowDirectPortalPaths: boolean;
}

export type HostRoutingDecision =
  | { action: "next"; cachePrivateNoStore: boolean }
  | { action: "rewrite"; pathname: string; cachePrivateNoStore: true }
  | { action: "not_found"; cachePrivateNoStore: true };

function normalizeHost(raw: string): string {
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.replace(/:(80|443)$/, "");
}

function isBypassPath(pathname: string): boolean {
  return pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/_next/");
}

function hasPrefixSegment(pathname: string, segment: "/partner" | "/admin"): boolean {
  return pathname === segment || pathname.startsWith(`${segment}/`);
}

function prefixPath(pathname: string, prefix: "/partner" | "/admin"): string {
  if (hasPrefixSegment(pathname, prefix)) return pathname;
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}

/**
 * Pure subdomain routing decision (ADR-05 & R8).
 * - `partner.<domain>` rewrites into `/partner/*` and forces `Cache-Control: private, no-store`.
 * - `admin.<domain>` rewrites into `/admin/*` and forces `Cache-Control: private, no-store`.
 * - Direct `/partner` or `/admin` on the public host returns 404 in production,
 *   and passes through (uncached) in local development.
 */
export function resolveHostRouting(
  rawHost: string | null | undefined,
  pathname: string,
  config: HostRoutingConfig,
): HostRoutingDecision {
  const host = normalizeHost(rawHost ?? "");
  const partnerHost = normalizeHost(config.partnerHost);
  const adminHost = normalizeHost(config.adminHost);

  if (host && host === partnerHost) {
    if (isBypassPath(pathname)) return { action: "next", cachePrivateNoStore: true };
    const rewritten = prefixPath(pathname, "/partner");
    return rewritten === pathname
      ? { action: "next", cachePrivateNoStore: true }
      : { action: "rewrite", pathname: rewritten, cachePrivateNoStore: true };
  }

  if (host && host === adminHost) {
    if (isBypassPath(pathname)) return { action: "next", cachePrivateNoStore: true };
    const rewritten = prefixPath(pathname, "/admin");
    return rewritten === pathname
      ? { action: "next", cachePrivateNoStore: true }
      : { action: "rewrite", pathname: rewritten, cachePrivateNoStore: true };
  }

  if (hasPrefixSegment(pathname, "/partner") || hasPrefixSegment(pathname, "/admin")) {
    return config.allowDirectPortalPaths
      ? { action: "next", cachePrivateNoStore: true }
      : { action: "not_found", cachePrivateNoStore: true };
  }

  return { action: "next", cachePrivateNoStore: false };
}
