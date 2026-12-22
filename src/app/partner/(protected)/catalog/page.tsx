import { PartnerCatalogAndBookingView } from "@/components/partner/PartnerCatalogAndBookingView";
import { listPartnerCatalogSchedulesForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerCatalogPage() {
  const catalog = await listPartnerCatalogSchedulesForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Confidential trade rates</span>
          </div>
          <h1 className="split-form-heading">B2B net-rate departure catalog</h1>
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
