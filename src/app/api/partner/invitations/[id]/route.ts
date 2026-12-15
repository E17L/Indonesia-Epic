import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { revokePartnerStaffInvitationForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await revokePartnerStaffInvitationForCurrentRequest(id);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "DELETE /api/partner/invitations/[id]");
  }
}
