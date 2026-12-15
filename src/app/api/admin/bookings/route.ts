import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listAdminBookingsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const rawFilters = {
      channel: sp.get("channel") ?? undefined,
      status: sp.get("status") ?? undefined,
      agencyId: sp.get("agencyId") || undefined,
      departureFrom: sp.get("departureFrom") || undefined,
      departureTo: sp.get("departureTo") || undefined,
      search: sp.get("search") || undefined,
    };
    const data = await listAdminBookingsForCurrentRequest(rawFilters);
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/bookings");
  }
}
