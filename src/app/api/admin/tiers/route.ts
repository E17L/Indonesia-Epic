import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import {
  createAdminPartnerTierForCurrentRequest,
  listAdminPartnerTiersForCurrentRequest,
} from "@/server/services/admin-tier-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tiers = await listAdminPartnerTiersForCurrentRequest();
    return NextResponse.json(
      { tiers },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/tiers");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const tier = await createAdminPartnerTierForCurrentRequest(body);
    return NextResponse.json(
      { tier },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/admin/tiers");
  }
}
