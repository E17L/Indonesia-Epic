import { PartnerCatalogAndBookingView } from "@/components/partner/PartnerCatalogAndBookingView";
import { listPartnerCatalogSchedulesForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerCatalogPage() {
  const catalog = await listPartnerCatalogSchedulesForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>B2B Net-Rate Departure Catalog</h1>
          <p className="muted-copy">
            Active Tier: <strong>{catalog.agency.tierName}</strong> (
            {catalog.agency.defaultDiscountPercent}% default discount).
          </p>
        </div>
      </div>

      <PartnerCatalogAndBookingView
        schedules={catalog.schedules}
        canBook={catalog.agency.canBook}
      />
    </div>
  );
}
