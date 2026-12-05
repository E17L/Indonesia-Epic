import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Indonesia Epic",
  description: "Tour booking platform",
};

// Phase 2 introduces locale-prefixed routing with next-intl (en, id).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
