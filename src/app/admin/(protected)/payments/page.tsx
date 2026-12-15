import { AdminPaymentSettlementManager } from "@/components/admin/AdminPaymentSettlementManager";
import { listAdminManualPaymentsForCurrentRequest } from "@/server/services/admin-payment-service";

export const dynamic = "force-dynamic";

export default async function AdminManualPaymentsPage() {
  const queue = await listAdminManualPaymentsForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Manual Bank-Transfer Settlements</h1>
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
