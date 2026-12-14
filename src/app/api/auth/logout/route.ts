import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { signOutCurrentSession } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await signOutCurrentSession();
    return NextResponse.json(
      { signedOut: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/auth/logout");
  }
}
