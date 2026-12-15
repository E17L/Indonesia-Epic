"use client";

import { useCallback, useState } from "react";
import type {
  AdminAuditLogFiltersInput,
  AdminBookingFiltersInput,
  AdminRecordRefundInput,
} from "@/server/domain/admin-operations-schemas";
import type {
  AdminDetailedAuditLogDto,
  AdminRefundEntryDto,
  AdminRefundablePaymentOptionDto,
  AdminUnifiedBookingsWorkspaceDto,
  CapacityReconciliationReport,
} from "@/server/services/admin-operations-service";
import {
  cancelAdminBookingApi,
  fetchAdminAuditLogsApi,
  fetchAdminBookingsApi,
  fetchAdminRefundsWorkspaceApi,
  recordAdminManualRefundApi,
  runAdminCapacityReconciliationApi,
} from "@/services/admin/admin-operations-api";

export function useAdminUnifiedBookings(initialData: AdminUnifiedBookingsWorkspaceDto) {
  const [workspace, setWorkspace] = useState<AdminUnifiedBookingsWorkspaceDto>(initialData);
  const [filters, setFilters] = useState<AdminBookingFiltersInput>({
    channel: "all",
    status: "all",
  });
  const [loading, setLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const applyFilters = useCallback(async (nextFilters: AdminBookingFiltersInput) => {
    setFilters(nextFilters);
    setLoading(true);
    setErrorMessage(null);
    try {
      const fresh = await fetchAdminBookingsApi(nextFilters);
      setWorkspace(fresh);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to filter bookings");
    } finally {
      setLoading(false);
    }
  }, []);

  const cancelReservation = useCallback(
    async (bookingId: string, bookingReference: string, reason: string) => {
      setCancellingId(bookingId);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const res = await cancelAdminBookingApi(bookingId, { reason });
        const fresh = await fetchAdminBookingsApi(filters);
        setWorkspace(fresh);
        setSuccessMessage(
          `Cancelled ${bookingReference} and released ${res.releasedSlots} seat(s) back to shared schedule inventory.`,
        );
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Cancellation failed");
        return false;
      } finally {
        setCancellingId(null);
      }
    },
    [filters],
  );

  return {
    bookings: workspace.bookings,
    agencies: workspace.agencies,
    filters,
    loading,
    cancellingId,
    errorMessage,
    successMessage,
    applyFilters,
    cancelReservation,
  };
}

export function useAdminRefundsManager(initialData: {
  refunds: AdminRefundEntryDto[];
  refundablePayments: AdminRefundablePaymentOptionDto[];
}) {
  const [workspace, setWorkspace] = useState(initialData);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const fresh = await fetchAdminRefundsWorkspaceApi();
    setWorkspace(fresh);
  }, []);

  const recordRefund = useCallback(
    async (payload: AdminRecordRefundInput) => {
      setSubmitting(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const res = await recordAdminManualRefundApi(payload);
        await reload();
        setSuccessMessage(
          `Recorded manual refund (${res.paymentStatus === "refunded" ? "full settlement refunded" : "partial refund"}).`,
        );
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Refund recording failed");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [reload],
  );

  return {
    refunds: workspace.refunds,
    refundablePayments: workspace.refundablePayments,
    submitting,
    errorMessage,
    successMessage,
    recordRefund,
  };
}

export function useAdminAuditLogsViewer(initialLogs: AdminDetailedAuditLogDto[]) {
  const [logs, setLogs] = useState<AdminDetailedAuditLogDto[]>(initialLogs);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filterLogs = useCallback(async (filters: AdminAuditLogFiltersInput) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const fresh = await fetchAdminAuditLogsApi(filters);
      setLogs(fresh);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to load audit logs");
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    logs,
    loading,
    errorMessage,
    filterLogs,
  };
}

export function useAdminCapacityReconcile(initialDriftCount: number) {
  const [driftCount, setDriftCount] = useState(initialDriftCount);
  const [lastReport, setLastReport] = useState<CapacityReconciliationReport | null>(null);
  const [running, setRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runCheck = useCallback(async () => {
    setRunning(true);
    setErrorMessage(null);
    try {
      const report = await runAdminCapacityReconciliationApi();
      setDriftCount(report.driftCount);
      setLastReport(report);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Reconciliation check failed");
    } finally {
      setRunning(false);
    }
  }, []);

  return {
    driftCount,
    lastReport,
    running,
    errorMessage,
    runCheck,
  };
}
