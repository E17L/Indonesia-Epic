import { AdminUnifiedBookingManager } from "@/components/admin/AdminUnifiedBookingManager";
import { listAdminBookingsForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminUnifiedBookingsPage() {
  const workspace = await listAdminBookingsForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Unified B2C + B2B Reservations</h1>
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
