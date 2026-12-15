import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { extractClientIp } from "@/server/security/rate-limiter";
import { registerPartnerAgencyForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const clientIp = extractClientIp(request.headers);
    const result = await registerPartnerAgencyForCurrentRequest(body, { clientIp });
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/partner/register");
  }
}
