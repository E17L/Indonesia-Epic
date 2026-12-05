import type { PublicScheduleDto } from "@/server/services/public-schedule-service";

export interface PackageAvailabilityResponse {
  packageId: string;
  slug: string;
  schedules: PublicScheduleDto[];
}

/**
 * Client-side service fetching real-time seat availability (`Cache-Control: no-store`).
 * Kept free of React hooks and UI concerns so any consumer can reuse or mock it.
 */
export async function fetchPackageAvailability(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicScheduleDto[]> {
  const response = await fetch(`/api/packages/${encodeURIComponent(slug)}/availability`, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch availability (HTTP ${response.status})`);
  }

  const data = (await response.json()) as Partial<PackageAvailabilityResponse>;
  return Array.isArray(data.schedules) ? data.schedules : [];
}
