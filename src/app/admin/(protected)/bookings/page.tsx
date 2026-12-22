import { AdminUnifiedBookingManager } from "@/components/admin/AdminUnifiedBookingManager";
import { listAdminBookingsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminUnifiedBookingsPage() {
  const workspace = await listAdminBookingsForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Unified ledger</span>
          </div>
          <h1 className="split-form-heading">Unified B2C + B2B reservations</h1>
          <p className="muted-copy">
            Search and filter direct storefront and partner agency bookings, download financial
            PDFs, or manually cancel active reservations to release shared capacity.
          </p>
        </div>
      </div>

      <AdminUnifiedBookingManager initialData={workspace} />
    </div>
  );
}
