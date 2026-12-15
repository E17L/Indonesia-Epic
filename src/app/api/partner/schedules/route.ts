import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listPartnerCatalogSchedulesForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const catalog = await listPartnerCatalogSchedulesForCurrentRequest();
    return NextResponse.json(catalog, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/schedules");
  }
}
