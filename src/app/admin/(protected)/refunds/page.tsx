import { AdminRefundManager } from "@/components/admin/AdminRefundManager";
import { listAdminRefundsWorkspaceForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminRefundsPage() {
  const workspace = await listAdminRefundsWorkspaceForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Manual Refunds &amp; Queued Late-Payment Refunds</h1>
          <p className="muted-copy">
            Record partial or full manual refunds against settled payments and process any queued
            late-payment refunds with full administrative audit logging.
          </p>
        </div>
      </div>

      <AdminRefundManager initialData={workspace} />
    </div>
  );
}
