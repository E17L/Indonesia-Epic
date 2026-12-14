import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { retryB2cBookingPaymentForCurrentRequest } from "@/server/services/checkout-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const payment = await retryB2cBookingPaymentForCurrentRequest(id, body, {
      publicOrigin: request.nextUrl.origin,
    });
    return NextResponse.json(
      { payment },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/bookings/[id]/pay");
  }
}
