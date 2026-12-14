import type {
  CreatePartnerTierInput,
  UpdatePartnerTierInput,
} from "@/server/domain/admin-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type { AdminPartnerTierDto } from "@/server/services/admin-tier-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAdminPartnerTiers(): Promise<AdminPartnerTierDto[]> {
  const response = await fetch("/api/admin/tiers", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load partner tiers"));
  }
  const data = (await response.json()) as { tiers: AdminPartnerTierDto[] };
  return data.tiers;
}

export async function createAdminPartnerTierRequest(
  payload: CreatePartnerTierInput,
): Promise<AdminPartnerTierDto> {
  const response = await fetch("/api/admin/tiers", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to create partner tier"));
  }
  const data = (await response.json()) as { tier: AdminPartnerTierDto };
  return data.tier;
}

export async function updateAdminPartnerTierRequest(
  tierId: string,
  payload: UpdatePartnerTierInput,
): Promise<AdminPartnerTierDto> {
  const response = await fetch(`/api/admin/tiers/${encodeURIComponent(tierId)}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to update partner tier"));
  }
  const data = (await response.json()) as { tier: AdminPartnerTierDto };
  return data.tier;
}
