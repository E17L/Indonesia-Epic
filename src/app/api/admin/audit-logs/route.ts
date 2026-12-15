import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { listAdminAuditLogsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const logs = await listAdminAuditLogsForCurrentRequest({
      entityType: sp.get("entityType") || undefined,
      actionSearch: sp.get("actionSearch") || undefined,
      limit: sp.get("limit") || undefined,
    });
    return NextResponse.json(
      { logs },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/audit-logs");
  }
}
