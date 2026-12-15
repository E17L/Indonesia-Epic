import Link from "next/link";
import { AdminCapacityReconcileWidget } from "@/components/admin/AdminCapacityReconcileWidget";
import { formatCurrency, formatCutoffWib } from "@/lib/formatters";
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
            Unified B2C + B2B revenue analytics, shared departure capacity, pending manual bank
            transfers, refunds, and administrative audit trail.
          </p>
        </div>
        <div className="btn-row">
          <Link href="/admin/bookings" className="btn btn-primary">
            Unified Bookings
          </Link>
          <Link href="/admin/payments" className="btn btn-secondary">
            Bank Transfers ({overview.pendingBankTransfersCount})
          </Link>
          <Link href="/admin/refunds" className="btn btn-secondary">
            Refunds ({overview.pendingRefundsCount})
          </Link>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">Total Settled Revenue (B2C + B2B)</p>
          <p className="stat-value">
            {formatCurrency(overview.totalSettledRevenue, overview.currency, "en")}
          </p>
          <p className="muted-copy">
            {overview.b2cMetrics.confirmedBookingsCount + overview.b2bMetrics.confirmedBookingsCount}{" "}
            confirmed/completed bookings
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">B2C Direct Channel</p>
          <p className="stat-value">
            {formatCurrency(overview.b2cMetrics.settledRevenueAmount, overview.currency, "en")}
          </p>
          <p className="muted-copy">
            {overview.b2cMetrics.confirmedBookingsCount} booking(s) ·{" "}
            {overview.b2cMetrics.confirmedPaxCount} traveler(s)
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">B2B Partner Agency Channel</p>
          <p className="stat-value">
            {formatCurrency(overview.b2bMetrics.settledRevenueAmount, overview.currency, "en")}
          </p>
          <p className="muted-copy">
            {overview.b2bMetrics.confirmedBookingsCount} booking(s) ·{" "}
            {overview.b2bMetrics.confirmedPaxCount} traveler(s)
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Pending Manual Bank Transfers</p>
          <p className="stat-value">{overview.pendingBankTransfersCount}</p>
          <p className="muted-copy">
            {formatCurrency(overview.pendingBankTransfersAmount, overview.currency, "en")} awaiting
            verification
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Pending Queued Refunds</p>
          <p className="stat-value">{overview.pendingRefundsCount}</p>
          <p className="muted-copy">
            {formatCurrency(overview.pendingRefundsAmount, overview.currency, "en")} queued
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Reserved / Total Active Seats</p>
          <p className="stat-value">
            {overview.totalActiveReserved} / {overview.totalActiveCapacity}
          </p>
          <p className="muted-copy">
            {overview.activeSchedules} active schedule(s) · {overview.activePartnerTiers} tier(s)
          </p>
        </div>
      </div>

      <AdminCapacityReconcileWidget initialDriftCount={overview.capacityDriftCount} />

      <section className="surface-panel form-stack" aria-labelledby="recent-audits-heading">
        <div className="section-header">
          <h2 id="recent-audits-heading" className="panel-heading">
            Recent Administrative Audit Trail
          </h2>
          <Link href="/admin/audit-logs" className="section-link">
            View Full Audit Log →
          </Link>
        </div>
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
