import { PartnerFinanceSummaryView } from "@/components/partner/PartnerFinanceSummaryView";
import { getPartnerFinancialSummaryForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerFinancePage() {
  const summary = await getPartnerFinancialSummaryForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Finance, Settlements &amp; PDF Documents</h1>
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
