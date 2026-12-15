import type { AdminReviewPartnerInput } from "@/server/domain/partner-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type {
  AdminPartnerAgencyDto,
  AdminPartnerTierOptionDto,
} from "@/server/services/admin-partner-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAdminPartnersWorkspace(): Promise<{
  agencies: AdminPartnerAgencyDto[];
  tierOptions: AdminPartnerTierOptionDto[];
}> {
  const response = await fetch("/api/admin/partners", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load partner agencies"));
  }
  return (await response.json()) as {
    agencies: AdminPartnerAgencyDto[];
    tierOptions: AdminPartnerTierOptionDto[];
  };
}

export async function reviewAdminPartnerAgencyRequest(
  agencyId: string,
  payload: AdminReviewPartnerInput,
): Promise<AdminPartnerAgencyDto> {
  const response = await fetch(`/api/admin/partners/${encodeURIComponent(agencyId)}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to update partner status"));
  }
  const data = (await response.json()) as { agency: AdminPartnerAgencyDto };
  return data.agency;
}
