import { PartnerTeamManager } from "@/components/partner/PartnerTeamManager";
import { isDomainError } from "@/server/domain/errors";
import {
  getCurrentPartnerPortalGuardState,
  listPartnerTeamForCurrentRequest,
} from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerTeamPage() {
  const guard = await getCurrentPartnerPortalGuardState();
  if (guard.state !== "authorized" || guard.staff.role !== "agency_admin") {
    return (
      <section className="surface-panel" role="alert">
        <span className="badge badge-sold">403 Restricted</span>
        <h1 className="panel-heading">Agency Administrator Required</h1>
        <p className="muted-copy">
          Only <code>agency_admin</code> accounts may manage sub-users and team invitations.
        </p>
      </section>
    );
  }

  let team;
  try {
    team = await listPartnerTeamForCurrentRequest();
  } catch (err) {
    if (isDomainError(err, "FORBIDDEN")) {
      return null;
    }
    throw err;
  }

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>Agency Team &amp; Sub-Users</h1>
          <p className="muted-copy">
            Invite booking agents or co-administrators and control portal access for your staff.
          </p>
        </div>
      </div>

      <PartnerTeamManager
        currentUserId={guard.staff.id}
        canMutate={team.canMutate}
        initialStaff={team.staff}
        initialInvitations={team.invitations}
      />
    </div>
  );
}
