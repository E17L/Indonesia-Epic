import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { reviewAdminPartnerAgencyForCurrentRequest } from "@/server/services/admin-partner-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const agency = await reviewAdminPartnerAgencyForCurrentRequest(id, body);
    return NextResponse.json(
      { agency },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/admin/partners/[id]");
  }
}
