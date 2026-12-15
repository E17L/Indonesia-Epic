import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { runCapacityReconciliationForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

async function handleReconcile(request: NextRequest) {
  try {
    const report = await runCapacityReconciliationForCurrentRequest(
      request.headers.get("authorization"),
    );
    return NextResponse.json(report, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "/api/cron/reconcile-capacity");
  }
}

export async function GET(request: NextRequest) {
  return handleReconcile(request);
}

export async function POST(request: NextRequest) {
  return handleReconcile(request);
}
