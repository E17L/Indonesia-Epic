import { AdminScheduleManager } from "@/components/admin/AdminScheduleManager";
import { getAdminSchedulesWorkspaceForCurrentRequest } from "@/server/services/admin-schedule-service";

export const dynamic = "force-dynamic";

export default async function AdminSchedulesPage() {
  const workspace = await getAdminSchedulesWorkspaceForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Tour Departure Schedules</h1>
          <p className="muted-copy">
            Configure departure dates, WIB booking cutoffs, retail prices, and shared B2C + B2B capacity.
          </p>
        </div>
      </div>
      <AdminScheduleManager initialSchedules={workspace.schedules} packages={workspace.packages} />
    </div>
  );
}
