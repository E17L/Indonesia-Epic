import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { getPartnerAgencyBookingDetailForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const booking = await getPartnerAgencyBookingDetailForCurrentRequest(id);
    return NextResponse.json(
      { booking },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/bookings/[id]");
  }
}
