import type { AppLocale } from "@/i18n/routing";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type { CustomerBookingSummaryDto } from "@/server/services/customer-account-service";
import type { CustomerBookingDetailDto } from "@/server/services/guest-booking-service";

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

export async function requestBookingLookupApi(payload: {
  bookingReference: string;
  email: string;
  locale: AppLocale;
  turnstileToken?: string | null;
}): Promise<{ accepted: true; message: string }> {
  const response = await fetch("/api/bookings/lookup", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to process booking lookup"));
  }
  return (await response.json()) as { accepted: true; message: string };
}

export async function updateBookingParticipantsApi(
  bookingId: string,
  payload: {
    accessToken?: string | null;
    participants: Array<{
      id: string;
      fullName: string;
      identityNumber?: string | null;
      specialRequests?: string | null;
    }>;
  },
): Promise<CustomerBookingDetailDto> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/participants`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to update traveler details"));
  }
  const data = (await response.json()) as { booking: CustomerBookingDetailDto };
  return data.booking;
}

export async function registerCustomerAccountApi(payload: {
  fullName: string;
  email: string;
  phone?: string | null;
  password: string;
}): Promise<{
  user: { id: string; email: string; fullName: string; emailVerified: boolean };
  requiresEmailConfirmation: boolean;
}> {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Registration failed"));
  }
  return (await response.json()) as {
    user: { id: string; email: string; fullName: string; emailVerified: boolean };
    requiresEmailConfirmation: boolean;
  };
}

export async function fetchMyBookingsApi(): Promise<CustomerBookingSummaryDto[]> {
  const response = await fetch("/api/me/bookings", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to load bookings"));
  }
  const data = (await response.json()) as { bookings: CustomerBookingSummaryDto[] };
  return data.bookings;
}

export async function linkGuestBookingsApi(): Promise<{
  linkedCount: number;
  bookingReferences: string[];
}> {
  const response = await fetch("/api/me/link-bookings", {
    method: "POST",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to link guest bookings"));
  }
  return (await response.json()) as { linkedCount: number; bookingReferences: string[] };
}
