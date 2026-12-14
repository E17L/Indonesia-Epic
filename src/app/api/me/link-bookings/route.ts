import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { linkVerifiedGuestBookingsForCurrentRequest } from "@/server/services/customer-account-service";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await linkVerifiedGuestBookingsForCurrentRequest();
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/me/link-bookings");
  }
}
