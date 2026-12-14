import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { extractClientIp } from "@/server/security/rate-limiter";
import { requestGuestBookingMagicLinkForCurrentRequest } from "@/server/services/guest-booking-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const clientIp = extractClientIp(request.headers);
    const result = await requestGuestBookingMagicLinkForCurrentRequest(body, {
      clientIp,
      publicOrigin: request.nextUrl.origin,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/bookings/lookup");
  }
}
