import type { ReactNode } from "react";

/** R8: B2B Partner Hub routes must never be statically cached or shared via CDN. */
export const dynamic = "force-dynamic";

export default function PartnerLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
