import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import {
  createAdminScheduleForCurrentRequest,
  getAdminSchedulesWorkspaceForCurrentRequest,
} from "@/server/services/admin-schedule-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const workspace = await getAdminSchedulesWorkspaceForCurrentRequest();
    return NextResponse.json(workspace, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/schedules");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const schedule = await createAdminScheduleForCurrentRequest(body);
    return NextResponse.json(
      { schedule },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/admin/schedules");
  }
}
