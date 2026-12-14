import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { ADMIN_ROLES } from "@/server/auth/types";
import { getCurrentSessionUser } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const user = await getCurrentSessionUser();
  if (user && user.isActive && (ADMIN_ROLES as readonly string[]).includes(user.role)) {
    redirect("/admin");
  }

  return (
    <main>
      <AdminLoginForm />
    </main>
  );
}
