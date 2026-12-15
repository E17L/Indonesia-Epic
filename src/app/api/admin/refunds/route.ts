import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import {
  listAdminRefundsWorkspaceForCurrentRequest,
  recordAdminManualRefundForCurrentRequest,
} from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const workspace = await listAdminRefundsWorkspaceForCurrentRequest();
    return NextResponse.json(workspace, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/refunds");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const refund = await recordAdminManualRefundForCurrentRequest(body);
    return NextResponse.json(
      { refund },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/admin/refunds");
  }
}
