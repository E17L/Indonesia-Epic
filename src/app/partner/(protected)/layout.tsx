import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PartnerAccessBlocked } from "@/components/partner/PartnerAccessBlocked";
import { PartnerHeader } from "@/components/partner/PartnerHeader";
import { getCurrentPartnerPortalGuardState } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function ProtectedPartnerLayout({ children }: { children: ReactNode }) {
  const guard = await getCurrentPartnerPortalGuardState();

  if (guard.state === "unauthenticated") {
    redirect("/partner/login");
  }

  if (guard.state === "forbidden") {
    return (
      <main className="portal-shell">
        <PartnerAccessBlocked email={guard.email} reason={guard.reason} />
      </main>
    );
  }

  return (
    <div className="portal-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <PartnerHeader
        companyName={guard.agency.companyName}
        agencyCode={guard.agency.agencyCode}
        tierName={guard.agency.tierName}
        agencyStatus={guard.agency.status}
        staffName={guard.staff.fullName}
        staffRole={guard.staff.role}
      />
      <main id="main-content" className="portal-main">
        <div className="container form-stack">
          {guard.agency.status === "suspended" ? (
            <div role="alert" className="alert-banner alert-error">
              Your agency account is currently suspended. New bookings and team invitations are
              disabled, while historical reservations remain accessible in read-only mode.
            </div>
          ) : null}
          {children}
        </div>
      </main>
    </div>
  );
}
