"use client";

import { useCallback, useState } from "react";
import type { CreateScheduleInput, UpdateScheduleInput } from "@/server/domain/admin-schemas";
import type { AdminScheduleDto } from "@/server/services/admin-schedule-service";
import {
  createAdminScheduleRequest,
  fetchAdminSchedulesWorkspace,
  updateAdminScheduleRequest,
} from "@/services/admin/admin-schedules-api";

export function useAdminSchedules(initialSchedules: AdminScheduleDto[]) {
  const [schedules, setSchedules] = useState<AdminScheduleDto[]>(initialSchedules);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const workspace = await fetchAdminSchedulesWorkspace();
    setSchedules(workspace.schedules);
  }, []);

  const createSchedule = useCallback(
    async (input: CreateScheduleInput): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        await createAdminScheduleRequest(input);
        await refresh();
        setSuccessMessage("Departure schedule created and audited.");
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to create schedule");
        return false;
      } finally {
        setPending(false);
      }
    },
    [refresh],
  );

  const updateSchedule = useCallback(
    async (scheduleId: string, patch: UpdateScheduleInput): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const updated = await updateAdminScheduleRequest(scheduleId, patch);
        setSchedules((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setSuccessMessage("Departure schedule updated and audited.");
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to update schedule");
        return false;
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return {
    schedules,
    pending,
    errorMessage,
    successMessage,
    createSchedule,
    updateSchedule,
  };
}
