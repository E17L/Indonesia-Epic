import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { DomainError, type DomainErrorCode } from "@/server/domain/errors";
import { logger } from "@/server/observability/logger";

export async function parseJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new DomainError("VALIDATION_FAILED", "Request body must be valid JSON");
  }
}

const STATUS_BY_DOMAIN_CODE: Record<DomainErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  EMAIL_NOT_VERIFIED: 403,
  CAPTCHA_FAILED: 403,
  AGENCY_NOT_APPROVED: 403,
  AGENCY_SUSPENDED: 403,
  SCHEDULE_NOT_FOUND: 404,
  TIER_NOT_FOUND: 404,
  AGENCY_NOT_FOUND: 404,
  USER_NOT_FOUND: 404,
  INVITATION_NOT_FOUND: 404,
  INVALID_OR_EXPIRED_INVITATION: 404,
  BOOKING_NOT_FOUND: 404,
  PAYMENT_NOT_FOUND: 404,
  REFUND_NOT_FOUND: 404,
  INVALID_OR_EXPIRED_MAGIC_LINK: 404,
  CAPACITY_EXCEEDED_OR_UNAVAILABLE: 409,
  CAPACITY_BELOW_RESERVED: 409,
  DUPLICATE_TIER_NAME: 409,
  DUPLICATE_INVITATION: 409,
  EMAIL_ALREADY_REGISTERED: 409,
  BOOKING_NOT_CANCELLABLE: 409,
  BOOKING_NOT_PAYABLE: 409,
  RECEIPT_NOT_AVAILABLE: 409,
  REFUND_ALREADY_PROCESSED: 409,
  BOOKING_CUTOFF_PASSED: 409,
  BOOKING_NOT_EDITABLE: 409,
  PACKAGE_NOT_PUBLISHED: 422,
  PAYMENT_METHOD_NOT_ALLOWED: 422,
  PAYMENT_PLAN_NOT_ALLOWED: 422,
  PAYMENT_AMOUNT_MISMATCH: 422,
  PAYMENT_NOT_SETTLED: 422,
  REFUND_EXCEEDS_PAYMENT: 422,
  RATE_LIMITED: 429,
  TOO_MANY_PENDING_BOOKINGS: 429,
  CAPACITY_DRIFT_DETECTED: 500,
  PAYMENT_GATEWAY_ERROR: 502,
  MAILING_LIST_ERROR: 502,
  AUTH_NOT_CONFIGURED: 503,
  DATABASE_NOT_CONFIGURED: 503,
  WEBHOOK_NOT_CONFIGURED: 503,
  PAYMENT_GATEWAY_NOT_CONFIGURED: 503,
  MAILING_LIST_NOT_CONFIGURED: 503,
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
          message: status === 500 ? "Internal processing error" : err.message,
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

export function toPdfResponse(input: {
  filename: string;
  pdfBuffer: Buffer;
  disposition?: "attachment" | "inline";
}): NextResponse {
  const safeFilename = input.filename.replace(/[^A-Za-z0-9._-]/g, "_");
  const mode = input.disposition === "inline" ? "inline" : "attachment";
  return new NextResponse(new Uint8Array(input.pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${mode}; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
