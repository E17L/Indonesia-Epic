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
      <div className="return-center">
        <section className="surface-panel return-card form-stack" role="alert">
          <span className="hero-accent-rule" aria-hidden="true" />
          <div>
            <span className="badge badge-sold">403 Restricted</span>
          </div>
          <h1 className="return-heading">Agency administrator required</h1>
          <p className="muted-copy">
            Only <code className="mono-code">agency_admin</code> accounts may manage sub-users and
            team invitations.
          </p>
        </section>
      </div>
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
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Staff access</span>
          </div>
          <h1 className="split-form-heading">Agency team &amp; sub-users</h1>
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
