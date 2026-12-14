import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { extractClientIp } from "@/server/security/rate-limiter";
import { initiateB2cCheckoutForCurrentRequest } from "@/server/services/checkout-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const clientIp = extractClientIp(request.headers);
    const booking = await initiateB2cCheckoutForCurrentRequest(body, {
      clientIp,
      publicOrigin: request.nextUrl.origin,
    });
    return NextResponse.json(
      { booking },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/bookings");
  }
}
