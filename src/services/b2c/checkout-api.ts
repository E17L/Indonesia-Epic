import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type { B2cCheckoutInput, B2cCheckoutResult } from "@/server/services/checkout-service";

async function readCheckoutError(response: Response, fallback: string): Promise<string> {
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

export async function submitB2cCheckoutRequest(
  payload: B2cCheckoutInput,
): Promise<B2cCheckoutResult> {
  const response = await fetch("/api/bookings", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readCheckoutError(response, "Unable to create reservation"));
  }

  const data = (await response.json()) as { booking: B2cCheckoutResult };
  return data.booking;
}

export async function retryB2cBookingPaymentRequest(
  bookingId: string,
  payload: { contactEmail?: string; locale?: "en" | "id" },
): Promise<{ bookingReference: string; invoiceNumber: string; paymentUrl: string; expiresAt: string }> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/pay`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readCheckoutError(response, "Unable to resume payment"));
  }

  const data = (await response.json()) as {
    payment: { bookingReference: string; invoiceNumber: string; paymentUrl: string; expiresAt: string };
  };
  return data.payment;
}
