import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { enforceHostScopedCookieOptions } from "@/server/auth/rbac";

/**
 * Refreshes an active Supabase Auth session inside `proxy.ts` using host-scoped
 * cookies (`ADR-05`). No-ops immediately for anonymous visitors without auth cookies
 * or when Supabase env vars are not yet configured.
 */
export async function refreshSupabaseSessionIfPresent(
  request: NextRequest,
  response: NextResponse,
): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return response;

  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
  if (!hasAuthCookie) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value);
          response.cookies.set(
            name,
            value,
            enforceHostScopedCookieOptions(options as Record<string, unknown>),
          );
        }
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}
