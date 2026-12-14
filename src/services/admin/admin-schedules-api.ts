import type { CreateScheduleInput, UpdateScheduleInput } from "@/server/domain/admin-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type {
  AdminPackageOptionDto,
  AdminScheduleDto,
} from "@/server/services/admin-schedule-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (data.error?.issues?.length) {
      return `${data.error.message}: ${data.error.issues.map((i) => `${i.path || "input"} (${i.message})`).join(", ")}`;
    }
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAdminSchedulesWorkspace(): Promise<{
  schedules: AdminScheduleDto[];
  packages: AdminPackageOptionDto[];
}> {
  const response = await fetch("/api/admin/schedules", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to load schedules"));
  }
  return (await response.json()) as {
    schedules: AdminScheduleDto[];
    packages: AdminPackageOptionDto[];
  };
}

export async function createAdminScheduleRequest(
  payload: CreateScheduleInput,
): Promise<AdminScheduleDto> {
  const response = await fetch("/api/admin/schedules", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to create schedule"));
  }
  const data = (await response.json()) as { schedule: AdminScheduleDto };
  return data.schedule;
}

export async function updateAdminScheduleRequest(
  scheduleId: string,
  payload: UpdateScheduleInput,
): Promise<AdminScheduleDto> {
  const response = await fetch(`/api/admin/schedules/${encodeURIComponent(scheduleId)}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Failed to update schedule"));
  }
  const data = (await response.json()) as { schedule: AdminScheduleDto };
  return data.schedule;
}
