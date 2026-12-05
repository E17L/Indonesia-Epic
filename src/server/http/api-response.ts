import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError, type DomainErrorCode } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";

const STATUS_BY_DOMAIN_CODE: Record<DomainErrorCode, number> = {
  VALIDATION_FAILED: 400,
  SCHEDULE_NOT_FOUND: 404,
  BOOKING_NOT_FOUND: 404,
  AGENCY_NOT_APPROVED: 403,
  PAYMENT_METHOD_NOT_ALLOWED: 422,
  PAYMENT_PLAN_NOT_ALLOWED: 422,
  CAPACITY_EXCEEDED_OR_UNAVAILABLE: 409,
  BOOKING_NOT_CANCELLABLE: 409,
  CAPACITY_DRIFT_DETECTED: 500,
  BOOKING_REFERENCE_COLLISION: 503,
};

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    issues?: Array<{ path: string; message: string }>;
  };
}

/**
 * Converts domain, validation, or unexpected errors into a safe JSON response.
 * Internal database/runtime details are logged server-side and never sent to clients.
 */
export function toErrorResponse(err: unknown, routeContext?: string): NextResponse<ApiErrorEnvelope> {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          message: "Invalid request payload",
          issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (err instanceof DomainError) {
    const status = STATUS_BY_DOMAIN_CODE[err.code] ?? 400;
    if (status >= 500) {
      logger.error("api.domain_error", { route: routeContext, code: err.code, details: err.details });
    }
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: status >= 500 ? "Internal processing error" : err.message,
        },
      },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  logger.error("api.unhandled_error", { route: routeContext, err });
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
