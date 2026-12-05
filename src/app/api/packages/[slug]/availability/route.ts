import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getPublishedPackageBySlug } from "@/server/cms/wordpress-client";
import { getDb } from "@/server/db/client";
import { toErrorResponse } from "@/server/http/api-response";
import { listPublicSchedules } from "@/server/services/public-schedule-service";

export const dynamic = "force-dynamic";

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[a-z0-9-]+$/i, "Invalid package slug");

/**
 * `GET /api/packages/[slug]/availability`
 * Real-time schedule availability looked up by package slug (public prices only, `no-store`).
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug: rawSlug } = await context.params;
    const slug = slugSchema.parse(rawSlug);

    const pkg = await getPublishedPackageBySlug(slug);
    if (!pkg) {
      return NextResponse.json(
        { error: { code: "PACKAGE_NOT_FOUND", message: "Tour package not found" } },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json(
        { packageId: pkg.id, slug: pkg.slug, schedules: [] },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const schedules = await listPublicSchedules(getDb(), { wpPackageId: pkg.id });
    return NextResponse.json(
      { packageId: pkg.id, slug: pkg.slug, schedules },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/packages/[slug]/availability");
  }
}
