import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listAdminPartnerAgenciesForCurrentRequest } from "@/server/services/admin-partner-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listAdminPartnerAgenciesForCurrentRequest();
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/partners");
  }
}
