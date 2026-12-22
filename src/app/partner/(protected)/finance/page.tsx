import { PartnerFinanceSummaryView } from "@/components/partner/PartnerFinanceSummaryView";
import { getPartnerFinancialSummaryForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerFinancePage() {
  const summary = await getPartnerFinancialSummaryForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Trade settlements</span>
          </div>
          <h1 className="split-form-heading">Finance, settlements &amp; PDF documents</h1>
          <p className="muted-copy">
            Track open 24-hour bank-transfer holds, submit wire references, and download B2B
            commercial invoices and official payment receipts.
          </p>
        </div>
      </div>

      <PartnerFinanceSummaryView initialSummary={summary} />
    </div>
  );
}
