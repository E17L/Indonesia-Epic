import type { Metadata } from "next";
import type { ReactNode } from "react";
import { themeCssVariablesText } from "@/theme/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Indonesia Epic — Curated Archipelago Tours",
    template: "%s | Indonesia Epic",
  },
  description: "Real-time Indonesian tour departures across volcanic highlands, marine parks, and cultural islands.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <style id="app-theme" dangerouslySetInnerHTML={{ __html: themeCssVariablesText }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
