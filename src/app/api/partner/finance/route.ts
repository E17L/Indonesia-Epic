import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { getPartnerFinancialSummaryForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const summary = await getPartnerFinancialSummaryForCurrentRequest();
    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/partner/finance");
  }
}
