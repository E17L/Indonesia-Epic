import { AdminPartnerManager } from "@/components/admin/AdminPartnerManager";
import { listAdminPartnerAgenciesForCurrentRequest } from "@/server/services/admin-partner-service";

export const dynamic = "force-dynamic";

export default async function AdminPartnersPage() {
  const workspace = await listAdminPartnerAgenciesForCurrentRequest();

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Agency onboarding</span>
          </div>
          <h1 className="split-form-heading">B2B partner agency approvals</h1>
          <p className="muted-copy">
            Review agency onboarding applications, assign commercial discount tiers, or suspend
            accounts.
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
