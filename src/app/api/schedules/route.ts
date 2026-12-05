import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { getPublicSchedulesByPackageId } from "@/server/services/public-schedule-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const result = await getPublicSchedulesByPackageId(
      request.nextUrl.searchParams.get("packageId") ?? "",
    );
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/schedules");
  }
}
