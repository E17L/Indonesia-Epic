"use client";

import { useCallback, useState } from "react";
import type {
  PartnerOpenInvitationDto,
  PartnerStaffMemberDto,
} from "@/server/services/partner-hub-service";
import {
  fetchPartnerTeamApi,
  invitePartnerStaffApi,
  revokePartnerInviteApi,
  updatePartnerStaffStatusApi,
} from "@/services/partner/partner-hub-api";

export function usePartnerTeam(initialData: {
  staff: PartnerStaffMemberDto[];
  invitations: PartnerOpenInvitationDto[];
}) {
  const [staff, setStaff] = useState<PartnerStaffMemberDto[]>(initialData.staff);
  const [invitations, setInvitations] = useState<PartnerOpenInvitationDto[]>(
    initialData.invitations,
  );
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const fresh = await fetchPartnerTeamApi();
    setStaff(fresh.staff);
    setInvitations(fresh.invitations);
  }, []);

  const inviteStaff = useCallback(
    async (email: string, role: "agency_admin" | "agency_agent"): Promise<boolean> => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        await invitePartnerStaffApi({ email, role });
        await refresh();
        setSuccessMessage(`Invitation sent to ${email}.`);
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Unable to send invitation");
        return false;
      } finally {
        setPending(false);
      }
    },
    [refresh],
  );

  const revokeInvite = useCallback(
    async (invitationId: string) => {
      setPending(true);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        await revokePartnerInviteApi(invitationId);
        await refresh();
        setSuccessMessage("Invitation revoked.");
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Unable to revoke invitation");
      } finally {
        setPending(false);
      }
    },
    [refresh],
  );

  const toggleMemberStatus = useCallback(async (member: PartnerStaffMemberDto) => {
    setPending(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const updated = await updatePartnerStaffStatusApi(member.id, {
        isActive: !member.isActive,
        reason: `Agency admin ${member.isActive ? "deactivated" : "activated"} sub-user`,
      });
      setStaff((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setSuccessMessage(
        `${updated.fullName} is now ${updated.isActive ? "active" : "deactivated"}.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to update team member");
    } finally {
      setPending(false);
    }
  }, []);

  return {
    staff,
    invitations,
    pending,
    errorMessage,
    successMessage,
    inviteStaff,
    revokeInvite,
    toggleMemberStatus,
  };
}
