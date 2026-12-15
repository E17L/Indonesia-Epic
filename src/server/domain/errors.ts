export type DomainErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "EMAIL_NOT_VERIFIED"
  | "EMAIL_ALREADY_REGISTERED"
  | "CAPTCHA_FAILED"
  | "RATE_LIMITED"
  | "TOO_MANY_PENDING_BOOKINGS"
  | "INVALID_CREDENTIALS"
  | "INVALID_OR_EXPIRED_MAGIC_LINK"
  | "INVALID_OR_EXPIRED_INVITATION"
  | "INVITATION_NOT_FOUND"
  | "DUPLICATE_INVITATION"
  | "USER_NOT_FOUND"
  | "AGENCY_NOT_FOUND"
  | "AGENCY_NOT_APPROVED"
  | "AGENCY_SUSPENDED"
  | "AUTH_NOT_CONFIGURED"
  | "DATABASE_NOT_CONFIGURED"
  | "WEBHOOK_NOT_CONFIGURED"
  | "PAYMENT_GATEWAY_NOT_CONFIGURED"
  | "PAYMENT_GATEWAY_ERROR"
  | "PAYMENT_NOT_FOUND"
  | "PAYMENT_AMOUNT_MISMATCH"
  | "BOOKING_NOT_PAYABLE"
  | "RECEIPT_NOT_AVAILABLE"
  | "BOOKING_CUTOFF_PASSED"
  | "BOOKING_NOT_EDITABLE"
  | "CAPACITY_EXCEEDED_OR_UNAVAILABLE"
  | "CAPACITY_BELOW_RESERVED"
  | "SCHEDULE_NOT_FOUND"
  | "TIER_NOT_FOUND"
  | "DUPLICATE_TIER_NAME"
  | "PACKAGE_NOT_PUBLISHED"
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
