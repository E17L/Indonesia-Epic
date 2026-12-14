import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { updateB2cBookingParticipantsForCurrentRequest } from "@/server/services/guest-booking-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const booking = await updateB2cBookingParticipantsForCurrentRequest(id, body);
    return NextResponse.json(
      { booking },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/bookings/[id]/participants");
  }
}
