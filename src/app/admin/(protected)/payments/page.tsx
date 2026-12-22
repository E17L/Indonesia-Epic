import { AdminPaymentSettlementManager } from "@/components/admin/AdminPaymentSettlementManager";
import { listAdminManualPaymentsForCurrentRequest } from "@/server/services/admin-payment-service";

export const dynamic = "force-dynamic";

export default async function AdminManualPaymentsPage() {
  const queue = await listAdminManualPaymentsForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Treasury queue</span>
          </div>
          <h1 className="split-form-heading">Manual bank-transfer settlements</h1>
          <p className="muted-copy">
            Verify incoming B2B wire transfers, confirm held reservations, dispatch partner
            confirmations, and download commercial invoices &amp; payment receipts.
          </p>
        </div>
      </div>

      <AdminPaymentSettlementManager initialData={queue} />
    </div>
  );
}
