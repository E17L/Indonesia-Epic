import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import {
  formatScheduleManifestCsv,
  getAdminScheduleManifestForCurrentRequest,
} from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const manifest = await getAdminScheduleManifestForCurrentRequest(id);
    const wantsCsv =
      request.nextUrl.searchParams.get("format") === "csv" ||
      (request.headers.get("accept") ?? "").includes("text/csv");

    if (wantsCsv) {
      const csv = formatScheduleManifestCsv(manifest);
      const safeSlug = manifest.schedule.packageSlug.replace(/[^A-Za-z0-9_-]/g, "_");
      const filename = `manifest-${safeSlug}-${manifest.schedule.departureDate}.csv`;
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(manifest, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/admin/schedules/[id]/manifest");
  }
}
