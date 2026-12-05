import { NextResponse, type NextRequest } from "next/server";
import { resolveHostRouting } from "@/server/http/host-routing";

export function proxy(request: NextRequest): NextResponse {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const decision = resolveHostRouting(host, request.nextUrl.pathname, {
    publicHost: process.env.APP_PUBLIC_HOST ?? "localhost:3000",
    partnerHost: process.env.APP_PARTNER_HOST ?? "partner.localhost:3000",
    adminHost: process.env.APP_ADMIN_HOST ?? "admin.localhost:3000",
    allowDirectPortalPaths: process.env.NODE_ENV !== "production",
  });

  let response: NextResponse;
  if (decision.action === "not_found") {
    response = new NextResponse("Not Found", { status: 404 });
  } else if (decision.action === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    response = NextResponse.rewrite(url);
  } else {
    response = NextResponse.next();
  }

  if (decision.cachePrivateNoStore) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
