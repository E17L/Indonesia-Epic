import Link from "next/link";
import { formatCutoffWib } from "@/lib/formatters";
import { getAdminOverviewForCurrentRequest } from "@/server/services/admin-overview-service";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const overview = await getAdminOverviewForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Operations &amp; Finance Overview</h1>
          <p className="muted-copy">
            Shared B2C + B2B departure inventory, commercial partner tiers, and recent audit activity.
          </p>
        </div>
        <div className="btn-row">
          <Link href="/admin/schedules" className="btn btn-primary">
            Manage Schedules
          </Link>
          <Link href="/admin/tiers" className="btn btn-secondary">
            Manage Partner Tiers
          </Link>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">Active Schedules</p>
          <p className="stat-value">
            {overview.activeSchedules} / {overview.totalSchedules}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Reserved / Total Active Seats</p>
          <p className="stat-value">
            {overview.totalActiveReserved} / {overview.totalActiveCapacity}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Active B2B Partner Tiers</p>
          <p className="stat-value">{overview.activePartnerTiers}</p>
        </div>
      </div>

      <section className="surface-panel" aria-labelledby="recent-audits-heading">
        <h2 id="recent-audits-heading" className="panel-heading">
          Recent Administrative Audit Trail
        </h2>
        {overview.recentAuditEntries.length === 0 ? (
          <p className="panel-note">No administrative changes recorded yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time (WIB)</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentAuditEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatCutoffWib(entry.createdAt, "en")}</td>
                    <td className="mono-code">{entry.action}</td>
                    <td className="mono-code">{entry.entityType}</td>
                    <td>{entry.actorEmail ?? "system"}</td>
                    <td className="muted-copy">{entry.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
