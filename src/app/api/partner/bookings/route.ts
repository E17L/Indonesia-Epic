import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import {
  createPartnerHubBookingForCurrentRequest,
  listPartnerAgencyBookingsForCurrentRequest,
} from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listPartnerAgencyBookingsForCurrentRequest();
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/bookings");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const booking = await createPartnerHubBookingForCurrentRequest(body, {
      partnerOrigin: request.nextUrl.origin,
    });
    return NextResponse.json(
      { booking },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/partner/bookings");
  }
}
