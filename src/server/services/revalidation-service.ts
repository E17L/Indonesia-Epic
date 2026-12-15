import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { buildRevalidationPlan } from "@/server/cms/cache-tags";
import { revalidatePayloadSchema, verifyRevalidateWebhook } from "@/server/cms/revalidate-webhook";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";

export type RevalidationOutcome =
  | { ok: true; status: 200; body: { revalidated: true; tags: string[]; paths: string[] } }
  | { ok: false; status: 400 | 401 | 503; code: string; message: string };

/**
 * Orchestrates HMAC verification, payload validation, and ISR tag/path purging
 * for incoming Headless WordPress content webhooks (FR-01).
 */
export function processCmsRevalidation(input: {
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
}): RevalidationOutcome {
  const env = serverEnv();
  if (!env.REVALIDATE_HMAC_SECRET) {
    return {
      ok: false,
      status: 503,
      code: "WEBHOOK_NOT_CONFIGURED",
      message: "Revalidation secret is not configured",
    };
  }

  const verification = verifyRevalidateWebhook({
    secret: env.REVALIDATE_HMAC_SECRET,
    previousSecret: env.REVALIDATE_HMAC_SECRET_PREVIOUS ?? null,
    rawBody: input.rawBody,
    signatureHeader: input.signatureHeader,
    timestampHeader: input.timestampHeader,
    maxSkewSeconds: env.REVALIDATE_MAX_SKEW_SECONDS,
  });

  if (!verification.ok) {
    logger.warn("cms.revalidate_rejected", { reason: verification.reason });
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED_WEBHOOK",
      message: "Invalid or expired webhook signature",
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(input.rawBody);
  } catch {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Request body must be valid JSON",
    };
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

  return {
    ok: true,
    status: 200,
    body: { revalidated: true, tags: plan.tags, paths: plan.paths },
  };
}
