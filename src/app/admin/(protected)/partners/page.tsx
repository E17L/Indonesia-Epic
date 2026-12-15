import { AdminPartnerManager } from "@/components/admin/AdminPartnerManager";
import { listAdminPartnerAgenciesForCurrentRequest } from "@/server/services/admin-partner-service";

export const dynamic = "force-dynamic";

export default async function AdminPartnersPage() {
  const workspace = await listAdminPartnerAgenciesForCurrentRequest();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>B2B Partner Agency Approvals</h1>
          <p className="muted-copy">
            Review agency onboarding applications, assign commercial discount tiers, or suspend accounts.
          </p>
        </div>
      </div>
      <AdminPartnerManager
        initialAgencies={workspace.agencies}
        tierOptions={workspace.tierOptions}
      />
    </div>
  );
}
