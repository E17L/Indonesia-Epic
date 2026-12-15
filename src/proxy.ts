import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { refreshSupabaseSessionIfPresent } from "@/server/auth/supabase-proxy";
import { resolveHostRouting } from "@/server/http/host-routing";
import { applySecurityHeaders } from "@/server/security/security-headers";

const handleI18nRouting = createIntlMiddleware(routing);

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const { pathname } = request.nextUrl;
  const isProduction = process.env.NODE_ENV === "production";

  const decision = resolveHostRouting(host, pathname, {
    publicHost: process.env.APP_PUBLIC_HOST ?? "localhost:3000",
    partnerHost: process.env.APP_PARTNER_HOST ?? "partner.localhost:3000",
    adminHost: process.env.APP_ADMIN_HOST ?? "admin.localhost:3000",
    allowDirectPortalPaths: !isProduction,
  });

  const isApiPath = pathname === "/api" || pathname.startsWith("/api/");
  const isPrivatePortalOrApi = decision.cachePrivateNoStore || isApiPath;

  if (decision.action === "not_found") {
    const notFoundRes = new NextResponse("Not Found", {
      status: 404,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
    return applySecurityHeaders(notFoundRes, {
      isProduction,
      isPrivatePortalOrApi: true,
    });
  }

  if (decision.action === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    const response = NextResponse.rewrite(url);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    const refreshed = await refreshSupabaseSessionIfPresent(request, response);
    return applySecurityHeaders(refreshed, {
      isProduction,
      isPrivatePortalOrApi: true,
    });
  }

  if (decision.cachePrivateNoStore) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    const refreshed = await refreshSupabaseSessionIfPresent(request, response);
    return applySecurityHeaders(refreshed, {
      isProduction,
      isPrivatePortalOrApi: true,
    });
  }

  // Server API routes are never locale-prefixed.
  if (isApiPath) {
    const refreshed = await refreshSupabaseSessionIfPresent(request, NextResponse.next());
    return applySecurityHeaders(refreshed, {
      isProduction,
      isPrivatePortalOrApi: true,
    });
  }

  const refreshed = await refreshSupabaseSessionIfPresent(request, handleI18nRouting(request));
  return applySecurityHeaders(refreshed, {
    isProduction,
    isPrivatePortalOrApi,
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
