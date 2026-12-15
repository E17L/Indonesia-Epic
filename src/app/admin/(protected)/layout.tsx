import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { ADMIN_ROLES } from "@/server/auth/types";
import { getCurrentSessionUser } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentSessionUser();

  if (!user) {
    redirect("/admin/login");
  }

  const isAuthorizedAdmin =
    user.isActive && (ADMIN_ROLES as readonly string[]).includes(user.role);

  if (!isAuthorizedAdmin) {
    return (
      <main className="portal-shell">
        <AdminAccessDenied email={user.email} role={user.role} />
      </main>
    );
  }

  return (
    <div className="portal-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <AdminHeader fullName={user.fullName} role={user.role} />
      <main id="main-content" className="portal-main">
        <div className="container">{children}</div>
      </main>
    </div>
  );
}
