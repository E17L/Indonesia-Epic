"use client";

import { useState, type FormEvent } from "react";
import { usePartnerTeam } from "@/hooks/usePartnerTeam";
import { formatShortDate } from "@/lib/formatters";
import type {
  PartnerOpenInvitationDto,
  PartnerStaffMemberDto,
} from "@/server/services/partner-hub-service";

export function PartnerTeamManager({
  currentUserId,
  canMutate,
  initialStaff,
  initialInvitations,
}: {
  currentUserId: string;
  canMutate: boolean;
  initialStaff: PartnerStaffMemberDto[];
  initialInvitations: PartnerOpenInvitationDto[];
}) {
  const team = usePartnerTeam({
    staff: initialStaff,
    invitations: initialInvitations,
  });

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"agency_agent" | "agency_admin">("agency_agent");

  async function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = await team.inviteStaff(inviteEmail, inviteRole);
    if (ok) setInviteEmail("");
  }

  return (
    <div className="form-stack">
      {team.errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {team.errorMessage}
        </div>
      ) : null}

      {team.successMessage ? (
        <div role="status" className="alert-banner alert-success">
          {team.successMessage}
        </div>
      ) : null}

      {canMutate ? (
        <section className="surface-panel" aria-labelledby="invite-staff-heading">
          <h2 id="invite-staff-heading" className="panel-heading">
            Invite Agency Team Member
          </h2>
          <form onSubmit={handleInvite} className="form-stack">
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Staff Work Email</span>
                <input
                  type="email"
                  required
                  maxLength={255}
                  className="input"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Role</span>
                <select
                  className="select"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as "agency_agent" | "agency_admin")
                  }
                >
                  <option value="agency_agent">Booking Agent (agency_agent)</option>
                  <option value="agency_admin">Agency Administrator (agency_admin)</option>
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={team.pending}>
                {team.pending ? "Sending…" : "Send Invitation Email"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {team.invitations.length > 0 ? (
        <section className="form-stack" aria-labelledby="open-invites-heading" data-reveal="">
          <h2 id="open-invites-heading" className="panel-heading-sm">
            Pending invitations ({team.invitations.length})
          </h2>
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Expires</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {team.invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td>{inv.email}</td>
                      <td className="mono-code">{inv.role}</td>
                      <td>{formatShortDate(inv.expiresAt.slice(0, 10), "en")}</td>
                      <td>
                        {canMutate ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-outline-brand btn-sm"
                            disabled={team.pending}
                            onClick={() => team.revokeInvite(inv.id)}
                          >
                            Revoke
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      <section className="form-stack" aria-labelledby="team-members-heading" data-reveal="">
        <h2 id="team-members-heading" className="panel-heading">
          Agency staff accounts ({team.staff.length})
        </h2>
        <div className="surface-panel table-card">
          <div className="table-scroll">
            <table className="data-table data-table-clean">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {team.staff.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.fullName}</strong>
                    </td>
                    <td>{m.email}</td>
                    <td className="mono-code">{m.role}</td>
                    <td>
                      <span className={`badge ${m.isActive ? "badge-ok" : "badge-sold"}`}>
                        {m.isActive ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td>
                      {canMutate && m.id !== currentUserId ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-outline-brand btn-sm"
                          disabled={team.pending}
                          onClick={() => team.toggleMemberStatus(m)}
                        >
                          {m.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                      ) : (
                        <span className="muted-copy">Current user</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
