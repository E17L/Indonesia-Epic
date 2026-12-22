import { AdminAuditLogViewer } from "@/components/admin/AdminAuditLogViewer";
import { listAdminAuditLogsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const logs = await listAdminAuditLogsForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Compliance &amp; governance</span>
          </div>
          <h1 className="split-form-heading">Administrative audit log</h1>
          <p className="muted-copy">
            Immutable operational and financial audit trail across schedules, partner approvals,
            manual settlements, cancellations, refunds, and capacity reconciliation.
          </p>
        </div>
      </div>

      <AdminAuditLogViewer initialLogs={logs} />
    </div>
  );
}
