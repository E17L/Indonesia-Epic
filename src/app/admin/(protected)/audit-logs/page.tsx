import { AdminAuditLogViewer } from "@/components/admin/AdminAuditLogViewer";
import { listAdminAuditLogsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const logs = await listAdminAuditLogsForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Administrative Audit Log</h1>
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
