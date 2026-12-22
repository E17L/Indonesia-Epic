import { AdminTierManager } from "@/components/admin/AdminTierManager";
import { listAdminPartnerTiersForCurrentRequest } from "@/server/services/admin-tier-service";

export const dynamic = "force-dynamic";

export default async function AdminPartnerTiersPage() {
  const tiers = await listAdminPartnerTiersForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Commercial pricing</span>
          </div>
          <h1 className="split-form-heading">B2B partner commercial tiers</h1>
          <p className="muted-copy">
            Default discount rates applied to public prices for approved partner agencies.
          </p>
        </div>
      </div>
      <AdminTierManager initialTiers={tiers} />
    </div>
  );
}
