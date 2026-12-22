import { AdminRefundManager } from "@/components/admin/AdminRefundManager";
import { listAdminRefundsWorkspaceForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminRefundsPage() {
  const workspace = await listAdminRefundsWorkspaceForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Disbursements</span>
          </div>
          <h1 className="split-form-heading">Manual refunds &amp; queued late-payment refunds</h1>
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
