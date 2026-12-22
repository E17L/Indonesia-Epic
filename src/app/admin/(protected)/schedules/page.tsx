import { AdminScheduleManager } from "@/components/admin/AdminScheduleManager";
import { getAdminSchedulesWorkspaceForCurrentRequest } from "@/server/services/admin-schedule-service";

export const dynamic = "force-dynamic";

export default async function AdminSchedulesPage() {
  const workspace = await getAdminSchedulesWorkspaceForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Shared inventory</span>
          </div>
          <h1 className="split-form-heading">Tour departure schedules</h1>
          <p className="muted-copy">
            Configure departure dates, WIB booking cutoffs, retail prices, and shared B2C + B2B
            capacity.
          </p>
        </div>
      </div>
      <AdminScheduleManager initialSchedules={workspace.schedules} packages={workspace.packages} />
    </div>
  );
}
