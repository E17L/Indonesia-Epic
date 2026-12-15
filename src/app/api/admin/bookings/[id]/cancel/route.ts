import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { cancelAdminBookingForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const result = await cancelAdminBookingForCurrentRequest(id, body);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/admin/bookings/[id]/cancel");
  }
}
