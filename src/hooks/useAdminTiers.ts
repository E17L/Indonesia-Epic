"use client";

import { useCallback, useState } from "react";
import type {
  CreatePartnerTierInput,
  UpdatePartnerTierInput,
} from "@/server/domain/admin-schemas";
import type { AdminPartnerTierDto } from "@/server/services/admin-tier-service";
import {
  createAdminPartnerTierRequest,
  fetchAdminPartnerTiers,
  updateAdminPartnerTierRequest,
} from "@/services/admin/admin-tiers-api";

export function useAdminTiers(initialTiers: AdminPartnerTierDto[]) {
  const [tiers, setTiers] = useState<AdminPartnerTierDto[]>(initialTiers);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchAdminPartnerTiers();
    setTiers(next);
  }, []);

  const createTier = useCallback(
    async (input: CreatePartnerTierInput): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        await createAdminPartnerTierRequest(input);
        await refresh();
        setSuccessMessage("Partner tier created and audited.");
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to create partner tier");
        return false;
      } finally {
        setPending(false);
      }
    },
    [refresh],
  );

  const updateTier = useCallback(
    async (tierId: string, patch: UpdatePartnerTierInput): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const updated = await updateAdminPartnerTierRequest(tierId, patch);
        setTiers((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setSuccessMessage("Partner tier updated and audited.");
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to update partner tier");
        return false;
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return {
    tiers,
    pending,
    errorMessage,
    successMessage,
    createTier,
    updateTier,
  };
}
