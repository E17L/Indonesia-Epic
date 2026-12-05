import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { verifyPackagePublished } from "@/server/cms/wordpress-client";
import { getDb } from "@/server/db/client";
import { toErrorResponse } from "@/server/http/api-response";
import { listPublicSchedules } from "@/server/services/public-schedule-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  packageId: z.string().trim().min(1).max(100),
});

/**
 * `GET /api/schedules?packageId=<wp_package_id>`
 * Real-time shared capacity availability for B2C pages (public prices only, `no-store`).
 */
export async function GET(request: NextRequest) {
  try {
    const { packageId } = querySchema.parse({
      packageId: request.nextUrl.searchParams.get("packageId") ?? "",
    });

    // BR-1: unpublished/archived WordPress packages expose no bookable schedules.
    const publishedPkg = await verifyPackagePublished(packageId);
    if (!publishedPkg) {
      return NextResponse.json(
        { schedules: [] },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json(
        { schedules: [] },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const schedules = await listPublicSchedules(getDb(), { wpPackageId: publishedPkg.id });
    return NextResponse.json(
      { schedules },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/schedules");
  }
}
