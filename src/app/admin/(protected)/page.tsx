import Link from "next/link";
import { AdminCapacityReconcileWidget } from "@/components/admin/AdminCapacityReconcileWidget";
import { formatCurrency, formatCutoffWib } from "@/lib/formatters";
import { getAdminOverviewForCurrentRequest } from "@/server/services/admin-overview-service";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const overview = await getAdminOverviewForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Control room</span>
          </div>
          <h1 className="split-form-heading">Operations &amp; finance overview</h1>
          <p className="muted-copy">
            Unified B2C + B2B revenue analytics, shared departure capacity, pending manual bank
            transfers, refunds, and administrative audit trail.
          </p>
        </div>
        <div className="btn-row">
          <Link href="/admin/bookings" className="btn btn-primary">
            Unified bookings{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </Link>
          <Link href="/admin/payments" className="btn btn-secondary btn-outline-brand">
            Bank transfers ({overview.pendingBankTransfersCount})
          </Link>
          <Link href="/admin/refunds" className="btn btn-secondary btn-outline-brand">
            Refunds ({overview.pendingRefundsCount})
          </Link>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-card-brand" data-reveal="">
          <p className="stat-label">Total settled revenue (B2C + B2B)</p>
          <p className="stat-value">
            {formatCurrency(overview.totalSettledRevenue, overview.currency, "en")}
          </p>
          <p className="stat-subcopy">
            {overview.b2cMetrics.confirmedBookingsCount + overview.b2bMetrics.confirmedBookingsCount}{" "}
            confirmed/completed bookings
          </p>
        </div>

        <div className="stat-card" data-reveal="">
          <p className="stat-label">B2C direct channel</p>
          <p className="stat-value">
            {formatCurrency(overview.b2cMetrics.settledRevenueAmount, overview.currency, "en")}
          </p>
          <p className="muted-copy">
            {overview.b2cMetrics.confirmedBookingsCount} booking(s) ·{" "}
            {overview.b2cMetrics.confirmedPaxCount} traveler(s)
          </p>
        </div>

        <div className="stat-card" data-reveal="">
          <p className="stat-label">B2B partner agency channel</p>
          <p className="stat-value">
            {formatCurrency(overview.b2bMetrics.settledRevenueAmount, overview.currency, "en")}
          </p>
          <p className="muted-copy">
            {overview.b2bMetrics.confirmedBookingsCount} booking(s) ·{" "}
            {overview.b2bMetrics.confirmedPaxCount} traveler(s)
          </p>
        </div>

        <div className="stat-card" data-reveal="">
          <p className="stat-label">Pending manual bank transfers</p>
          <p className="stat-value">{overview.pendingBankTransfersCount}</p>
          <p className="muted-copy">
            {formatCurrency(overview.pendingBankTransfersAmount, overview.currency, "en")} awaiting
            verification
          </p>
        </div>

        <div className="stat-card" data-reveal="">
          <p className="stat-label">Pending queued refunds</p>
          <p className="stat-value">{overview.pendingRefundsCount}</p>
          <p className="muted-copy">
            {formatCurrency(overview.pendingRefundsAmount, overview.currency, "en")} queued
          </p>
        </div>

        <div className="stat-card stat-card-mint" data-reveal="">
          <p className="stat-label">Reserved / total active seats</p>
          <p className="stat-value">
            {overview.totalActiveReserved} / {overview.totalActiveCapacity}
          </p>
          <p className="muted-copy">
            {overview.activeSchedules} active schedule(s) · {overview.activePartnerTiers} tier(s)
          </p>
        </div>
      </div>

      <AdminCapacityReconcileWidget initialDriftCount={overview.capacityDriftCount} />

      <section className="form-stack" aria-labelledby="recent-audits-heading" data-reveal="">
        <div className="section-header">
          <h2 id="recent-audits-heading" className="panel-heading">
            Recent administrative audit trail
          </h2>
          <Link href="/admin/audit-logs" className="section-link">
            View full audit log{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </div>
        {overview.recentAuditEntries.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No administrative changes recorded yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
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
                      <td className="mono-code booking-ref-code">{entry.action}</td>
                      <td className="mono-code">{entry.entityType}</td>
                      <td>{entry.actorEmail ?? "system"}</td>
                      <td className="muted-copy">{entry.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
