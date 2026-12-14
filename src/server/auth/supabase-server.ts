import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { enforceHostScopedCookieOptions } from "@/server/auth/rbac";
import { serverEnv } from "@/server/config/env";
import { DomainError } from "@/server/domain/errors";

export function isSupabaseAuthConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Creates a request-scoped Supabase Auth server client (`@supabase/ssr`) with
 * strictly host-scoped cookies (`ADR-05` — no cross-subdomain cookie sharing).
 */
export async function createSupabaseServerClient() {
  const env = serverEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new DomainError("AUTH_NOT_CONFIGURED", "Supabase Auth environment variables are not configured");
  }

  const cookieStore = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, enforceHostScopedCookieOptions(options as Record<string, unknown>));
          }
        } catch {
          // Called during a Server Component render; `proxy.ts` handles token refresh writes.
        }
      },
    },
  });
}
