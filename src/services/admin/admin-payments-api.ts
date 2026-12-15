import type { VerifyAdminManualPaymentInput } from "@/server/domain/partner-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type {
  AdminManualPaymentQueueDto,
  VerifyManualBankTransferResult,
} from "@/server/services/admin-payment-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAdminManualPaymentsApi(): Promise<AdminManualPaymentQueueDto> {
  const response = await fetch("/api/admin/payments", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load manual bank transfers"));
  }
  return (await response.json()) as AdminManualPaymentQueueDto;
}

export async function verifyAdminManualPaymentApi(
  paymentId: string,
  payload: VerifyAdminManualPaymentInput,
): Promise<VerifyManualBankTransferResult> {
  const response = await fetch(
    `/api/admin/payments/${encodeURIComponent(paymentId)}/verify-manual`,
    {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to verify manual bank transfer"));
  }
  return (await response.json()) as VerifyManualBankTransferResult;
}
