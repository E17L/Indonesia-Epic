import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { setPartnerSubUserActiveStatusForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const member = await setPartnerSubUserActiveStatusForCurrentRequest(id, body);
    return NextResponse.json(
      { member },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/partner/users/[id]");
  }
}
