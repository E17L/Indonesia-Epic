export type DomainErrorCode =
  | "VALIDATION_FAILED"
  | "CAPACITY_EXCEEDED_OR_UNAVAILABLE"
  | "SCHEDULE_NOT_FOUND"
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
