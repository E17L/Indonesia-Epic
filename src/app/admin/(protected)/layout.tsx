import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { PortalScrollReveal } from "@/components/shared/PortalScrollReveal";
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
      <main className="portal-shell portal-shell-surface">
        <AdminAccessDenied email={user.email} role={user.role} />
      </main>
    );
  }

  return (
    <div className="portal-shell">
      <PortalScrollReveal />
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <AdminHeader fullName={user.fullName} role={user.role} />
      <main id="main-content" className="portal-main">
        <div className="container">{children}</div>
      </main>
      <footer className="portal-footer">
        <div className="container portal-footer-inner">
          <div className="portal-footer-brand">
            <span className="footer-accent-bar portal-footer-bar" aria-hidden="true" />
            <span>Indonesia Epic · Operations &amp; Finance</span>
          </div>
          <nav className="portal-footer-links" aria-label="Admin Footer">
            <Link href="/admin/bookings">Bookings</Link>
            <Link href="/admin/schedules">Schedules</Link>
            <Link href="/admin/payments">Transfers</Link>
            <Link href="/admin/audit-logs">Audit Logs</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
