import type { ReactNode } from "react";

/** R8: Operations & Finance Admin routes must never be statically cached. */
export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
