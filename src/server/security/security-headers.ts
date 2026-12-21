import type { NextResponse } from "next/server";

export interface SecurityHeadersOptions {
  isProduction: boolean;
  isPrivatePortalOrApi: boolean;
}

/**
 * Builds defense-in-depth OWASP HTTP security headers (`NFR 4.2`, Phase 9 Hardening).
 */
export function buildSecurityHeaders(opts: SecurityHeadersOptions): Record<string, string> {
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://cms.indonesiaepic.com https://res.cloudinary.com https://images.unsplash.com",
    "font-src 'self' data:",
    "connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com",
    "frame-src https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  const headers: Record<string, string> = {
    "Content-Security-Policy": cspDirectives.join("; "),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "X-DNS-Prefetch-Control": "off",
  };

  if (opts.isProduction) {
    headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload";
  }

  if (opts.isPrivatePortalOrApi) {
    headers["X-Robots-Tag"] = "noindex, nofollow, noarchive";
  }

  return headers;
}

export function applySecurityHeaders(
  response: NextResponse,
  opts: SecurityHeadersOptions,
): NextResponse {
  const headers = buildSecurityHeaders(opts);
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value);
  }
  return response;
}
