import type {
  AcceptPartnerInviteInput,
  InvitePartnerStaffInput,
  PartnerBookingInput,
  PartnerRegistrationInput,
  SubmitPartnerBankTransferReferenceInput,
  UpdatePartnerStaffStatusInput,
} from "@/server/domain/partner-schemas";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type {
  PartnerBookingCreatedResult,
  PartnerFinancialSummaryDto,
  PartnerOpenInvitationDto,
  PartnerStaffMemberDto,
} from "@/server/services/partner-hub-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (data.error?.issues?.length) {
      return `${data.error.message}: ${data.error.issues.map((i) => `${i.path || "field"} (${i.message})`).join(", ")}`;
    }
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function registerPartnerAgencyApi(
  payload: PartnerRegistrationInput,
): Promise<{ agencyId: string; agencyCode: string; status: "pending_approval" }> {
  const response = await fetch("/api/partner/register", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Partner application failed"));
  }
  return (await response.json()) as {
    agencyId: string;
    agencyCode: string;
    status: "pending_approval";
  };
}

export async function acceptPartnerInviteApi(
  payload: AcceptPartnerInviteInput,
): Promise<{ userId: string; email: string; role: string; companyName: string }> {
  const response = await fetch("/api/partner/invitations/accept", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to accept invitation"));
  }
  return (await response.json()) as {
    userId: string;
    email: string;
    role: string;
    companyName: string;
  };
}

export async function createPartnerBookingApi(
  payload: PartnerBookingInput,
): Promise<PartnerBookingCreatedResult> {
  const response = await fetch("/api/partner/bookings", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to create B2B reservation"));
  }
  const data = (await response.json()) as { booking: PartnerBookingCreatedResult };
  return data.booking;
}

export async function fetchPartnerTeamApi(): Promise<{
  staff: PartnerStaffMemberDto[];
  invitations: PartnerOpenInvitationDto[];
  canMutate: boolean;
}> {
  const response = await fetch("/api/partner/users", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to load agency team"));
  }
  return (await response.json()) as {
    staff: PartnerStaffMemberDto[];
    invitations: PartnerOpenInvitationDto[];
    canMutate: boolean;
  };
}

export async function invitePartnerStaffApi(
  payload: InvitePartnerStaffInput,
): Promise<PartnerOpenInvitationDto> {
  const response = await fetch("/api/partner/users", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to send invitation"));
  }
  const data = (await response.json()) as { invitation: PartnerOpenInvitationDto };
  return data.invitation;
}

export async function revokePartnerInviteApi(invitationId: string): Promise<void> {
  const response = await fetch(`/api/partner/invitations/${encodeURIComponent(invitationId)}`, {
    method: "DELETE",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to revoke invitation"));
  }
}

export async function updatePartnerStaffStatusApi(
  userId: string,
  payload: UpdatePartnerStaffStatusInput,
): Promise<PartnerStaffMemberDto> {
  const response = await fetch(`/api/partner/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to update team member"));
  }
  const data = (await response.json()) as { member: PartnerStaffMemberDto };
  return data.member;
}

export async function fetchPartnerFinanceSummaryApi(): Promise<PartnerFinancialSummaryDto> {
  const response = await fetch("/api/partner/finance", {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to load financial summary"));
  }
  return (await response.json()) as PartnerFinancialSummaryDto;
}

export async function submitPartnerBankTransferReferenceApi(
  bookingId: string,
  payload: SubmitPartnerBankTransferReferenceInput,
): Promise<{
  bookingId: string;
  paymentId: string;
  paymentInvoiceNumber: string;
  submittedBankReference: string;
}> {
  const response = await fetch(
    `/api/partner/bookings/${encodeURIComponent(bookingId)}/submit-transfer`,
    {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to submit bank transfer reference"));
  }
  return (await response.json()) as {
    bookingId: string;
    paymentId: string;
    paymentInvoiceNumber: string;
    submittedBankReference: string;
  };
}
