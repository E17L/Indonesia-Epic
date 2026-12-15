"use client";

import { useCallback, useState } from "react";
import type { VerifyAdminManualPaymentInput } from "@/server/domain/partner-schemas";
import type { AdminManualPaymentQueueDto } from "@/server/services/admin-payment-service";
import {
  fetchAdminManualPaymentsApi,
  verifyAdminManualPaymentApi,
} from "@/services/admin/admin-payments-api";

export function useAdminManualPayments(initialData: AdminManualPaymentQueueDto) {
  const [queue, setQueue] = useState<AdminManualPaymentQueueDto>(initialData);
  const [filter, setFilter] = useState<"pending" | "paid" | "all">("all");
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const fresh = await fetchAdminManualPaymentsApi();
    setQueue(fresh);
  }, []);

  const verifyPayment = useCallback(
    async (paymentId: string, payload: VerifyAdminManualPaymentInput) => {
      setVerifyingId(paymentId);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const result = await verifyAdminManualPaymentApi(paymentId, payload);
        await reload();
        setSuccessMessage(
          result.alreadyVerified
            ? `Payment for ${result.bookingReference} was already verified (${result.receiptDocumentNumber}).`
            : `Verified bank transfer for ${result.bookingReference} — receipt ${result.receiptDocumentNumber} generated.`,
        );
        return result;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Verification failed");
        return null;
      } finally {
        setVerifyingId(null);
      }
    },
    [reload],
  );

  const filteredPayments = queue.payments.filter((item) => {
    if (filter === "pending") return item.paymentStatus === "pending";
    if (filter === "paid") return item.paymentStatus === "paid";
    return true;
  });

  return {
    summary: queue.summary,
    payments: filteredPayments,
    filter,
    setFilter,
    verifyingId,
    errorMessage,
    successMessage,
    verifyPayment,
  };
}
