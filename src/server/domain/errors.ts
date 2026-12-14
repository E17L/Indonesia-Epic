export type DomainErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_CREDENTIALS"
  | "AUTH_NOT_CONFIGURED"
  | "DATABASE_NOT_CONFIGURED"
  | "CAPACITY_EXCEEDED_OR_UNAVAILABLE"
  | "CAPACITY_BELOW_RESERVED"
  | "SCHEDULE_NOT_FOUND"
  | "TIER_NOT_FOUND"
  | "DUPLICATE_TIER_NAME"
  | "PACKAGE_NOT_PUBLISHED"
  | "AGENCY_NOT_APPROVED"
  | "PAYMENT_METHOD_NOT_ALLOWED"
  | "PAYMENT_PLAN_NOT_ALLOWED"
  | "BOOKING_NOT_FOUND"
  | "BOOKING_NOT_CANCELLABLE"
  | "CAPACITY_DRIFT_DETECTED"
  | "BOOKING_REFERENCE_COLLISION";

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "DomainError";
  }
}

export const isDomainError = (e: unknown, code?: DomainErrorCode): e is DomainError =>
  e instanceof DomainError && (code === undefined || e.code === code);
