import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { getPublicPackageAvailabilityBySlug } from "@/server/services/public-schedule-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const result = await getPublicPackageAvailabilityBySlug(slug);
    if (!result.found) {
      return NextResponse.json(
        { error: { code: "PACKAGE_NOT_FOUND", message: "Tour package not found" } },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { packageId: result.packageId, slug: result.slug, schedules: result.schedules },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/packages/[slug]/availability");
  }
}
