import { PartnerAcceptInviteForm } from "@/components/partner/PartnerAcceptInviteForm";

export const dynamic = "force-dynamic";

export default async function PartnerAcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  return (
    <main>
      <PartnerAcceptInviteForm token={token} />
    </main>
  );
}
