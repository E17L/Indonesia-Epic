"use client";

import { useCallback, useState } from "react";
import type { AdminReviewPartnerInput } from "@/server/domain/partner-schemas";
import type { AdminPartnerAgencyDto } from "@/server/services/admin-partner-service";
import { reviewAdminPartnerAgencyRequest } from "@/services/admin/admin-partners-api";

export function useAdminPartners(initialAgencies: AdminPartnerAgencyDto[]) {
  const [agencies, setAgencies] = useState<AdminPartnerAgencyDto[]>(initialAgencies);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const reviewAgency = useCallback(
    async (agencyId: string, payload: AdminReviewPartnerInput): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const updated = await reviewAdminPartnerAgencyRequest(agencyId, payload);
        setAgencies((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSuccessMessage(`Updated ${updated.companyName} to ${updated.status} (${updated.tierName}).`);
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to review partner agency");
        return false;
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return { agencies, pending, errorMessage, successMessage, reviewAgency };
}
