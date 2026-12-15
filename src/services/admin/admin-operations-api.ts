import type {
  AdminAuditLogFiltersInput,
  AdminBookingFiltersInput,
  AdminCancelBookingInput,
  AdminRecordRefundInput,
} from "@/server/domain/admin-operations-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type {
  AdminDetailedAuditLogDto,
  AdminRefundEntryDto,
  AdminRefundablePaymentOptionDto,
  AdminUnifiedBookingsWorkspaceDto,
  CapacityReconciliationReport,
} from "@/server/services/admin-operations-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (data.error?.issues?.length) {
      return `${data.error.message}: ${data.error.issues.map((i) => `${i.path || "field"} (${i.message})`).join(", ")}`;
    }
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAdminBookingsApi(
  filters: AdminBookingFiltersInput,
): Promise<AdminUnifiedBookingsWorkspaceDto> {
  const sp = new URLSearchParams();
  if (filters.channel && filters.channel !== "all") sp.set("channel", filters.channel);
  if (filters.status && filters.status !== "all") sp.set("status", filters.status);
  if (filters.agencyId) sp.set("agencyId", filters.agencyId);
  if (filters.departureFrom) sp.set("departureFrom", filters.departureFrom);
  if (filters.departureTo) sp.set("departureTo", filters.departureTo);
  if (filters.search?.trim()) sp.set("search", filters.search.trim());

  const qs = sp.toString();
  const response = await fetch(`/api/admin/bookings${qs ? `?${qs}` : ""}`, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load bookings"));
  }
  return (await response.json()) as AdminUnifiedBookingsWorkspaceDto;
}

export async function cancelAdminBookingApi(
  bookingId: string,
  payload: AdminCancelBookingInput,
): Promise<{
  bookingId: string;
  previousStatus: string;
  status: "cancelled";
  releasedSlots: number;
}> {
  const response = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to cancel reservation"));
  }
  return (await response.json()) as {
    bookingId: string;
    previousStatus: string;
    status: "cancelled";
    releasedSlots: number;
  };
}

export async function fetchAdminRefundsWorkspaceApi(): Promise<{
  refunds: AdminRefundEntryDto[];
  refundablePayments: AdminRefundablePaymentOptionDto[];
}> {
  const response = await fetch("/api/admin/refunds", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load refunds workspace"));
  }
  return (await response.json()) as {
    refunds: AdminRefundEntryDto[];
    refundablePayments: AdminRefundablePaymentOptionDto[];
  };
}

export async function recordAdminManualRefundApi(payload: AdminRecordRefundInput): Promise<{
  refundId: string;
  paymentId: string;
  amount: number;
  cumulativeRefundedAmount: number;
  remainingRefundableAmount: number;
  paymentStatus: "paid" | "refunded";
}> {
  const response = await fetch("/api/admin/refunds", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to record manual refund"));
  }
  const data = (await response.json()) as {
    refund: {
      refundId: string;
      paymentId: string;
      amount: number;
      cumulativeRefundedAmount: number;
      remainingRefundableAmount: number;
      paymentStatus: "paid" | "refunded";
    };
  };
  return data.refund;
}

export async function fetchAdminAuditLogsApi(
  filters: AdminAuditLogFiltersInput,
): Promise<AdminDetailedAuditLogDto[]> {
  const sp = new URLSearchParams();
  if (filters.entityType && filters.entityType !== "all") sp.set("entityType", filters.entityType);
  if (filters.actionSearch?.trim()) sp.set("actionSearch", filters.actionSearch.trim());
  if (filters.limit) sp.set("limit", String(filters.limit));

  const qs = sp.toString();
  const response = await fetch(`/api/admin/audit-logs${qs ? `?${qs}` : ""}`, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load audit logs"));
  }
  const data = (await response.json()) as { logs: AdminDetailedAuditLogDto[] };
  return data.logs;
}

export async function runAdminCapacityReconciliationApi(): Promise<CapacityReconciliationReport> {
  const response = await fetch("/api/cron/reconcile-capacity", {
    method: "POST",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Capacity reconciliation failed"));
  }
  return (await response.json()) as CapacityReconciliationReport;
}
