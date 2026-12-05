import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { buildRevalidationPlan } from "@/server/cms/cache-tags";
import { revalidatePayloadSchema, verifyRevalidateWebhook } from "@/server/cms/revalidate-webhook";
import { serverEnv } from "@/server/config/env";
import { toErrorResponse } from "@/server/http/api-response";
import { logger } from "@/server/observability/logger";

export const dynamic = "force-dynamic";

/**
 * Signed WordPress ISR revalidation webhook (`POST /api/revalidate`, FR-01).
 * Headers required:
 *   - `x-wp-webhook-timestamp`: Unix epoch seconds
 *   - `x-wp-webhook-signature`: `sha256=<hex>` over `${timestamp}.${rawBody}`
 */
export async function POST(request: NextRequest) {
  try {
    const env = serverEnv();
    if (!env.REVALIDATE_HMAC_SECRET) {
      return NextResponse.json(
        { error: { code: "WEBHOOK_NOT_CONFIGURED", message: "Revalidation secret is not configured" } },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const rawBody = await request.text();
    const verification = verifyRevalidateWebhook({
      secret: env.REVALIDATE_HMAC_SECRET,
      rawBody,
      signatureHeader: request.headers.get("x-wp-webhook-signature"),
      timestampHeader: request.headers.get("x-wp-webhook-timestamp"),
      maxSkewSeconds: env.REVALIDATE_MAX_SKEW_SECONDS,
    });

    if (!verification.ok) {
      logger.warn("cms.revalidate_rejected", { reason: verification.reason });
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED_WEBHOOK", message: "Invalid or expired webhook signature" } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "Request body must be valid JSON" } },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const payload = revalidatePayloadSchema.parse(json);
    const plan = buildRevalidationPlan(payload);

    for (const tag of plan.tags) {
      revalidateTag(tag, { expire: 0 });
    }
    for (const path of plan.paths) {
      revalidatePath(path);
    }

    logger.info("cms.revalidated", {
      contentType: payload.contentType,
      slug: payload.slug ?? null,
      wpId: payload.wpId ?? null,
      tagsCount: plan.tags.length,
      pathsCount: plan.paths.length,
    });

    return NextResponse.json(
      { revalidated: true, tags: plan.tags, paths: plan.paths },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/revalidate");
  }
}
