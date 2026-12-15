import { redirect } from "next/navigation";
import { PartnerLoginForm } from "@/components/partner/PartnerLoginForm";
import { getCurrentPartnerPortalGuardState } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerLoginPage() {
  const guard = await getCurrentPartnerPortalGuardState();
  if (guard.state === "authorized") {
    redirect("/partner");
  }

  return (
    <main>
      <PartnerLoginForm />
    </main>
  );
}
