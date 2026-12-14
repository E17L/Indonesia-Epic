import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listCustomerBookingsForCurrentRequest } from "@/server/services/customer-account-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const bookings = await listCustomerBookingsForCurrentRequest();
    return NextResponse.json(
      { bookings },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/me/bookings");
  }
}
