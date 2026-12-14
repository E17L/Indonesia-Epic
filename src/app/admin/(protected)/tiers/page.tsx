import { AdminTierManager } from "@/components/admin/AdminTierManager";
import { listAdminPartnerTiersForCurrentRequest } from "@/server/services/admin-tier-service";

export const dynamic = "force-dynamic";

export default async function AdminPartnerTiersPage() {
  const tiers = await listAdminPartnerTiersForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>B2B Partner Commercial Tiers</h1>
          <p className="muted-copy">
            Default discount rates applied to public prices for approved partner agencies.
          </p>
        </div>
      </div>
      <AdminTierManager initialTiers={tiers} />
    </div>
  );
}
