import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import {
  invitePartnerStaffMemberForCurrentRequest,
  listPartnerTeamForCurrentRequest,
} from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const team = await listPartnerTeamForCurrentRequest();
    return NextResponse.json(team, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/users");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const invitation = await invitePartnerStaffMemberForCurrentRequest(body, {
      partnerOrigin: request.nextUrl.origin,
    });
    return NextResponse.json(
      { invitation },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/partner/users");
  }
}
