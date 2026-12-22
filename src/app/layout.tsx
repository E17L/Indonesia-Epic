import type { Metadata } from "next";
import { Caveat, Montserrat } from "next/font/google";
import type { ReactNode } from "react";
import { themeCssVariablesText } from "@/theme/theme";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-montserrat",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Indonesia Epic — Curated Archipelago Tours",
    template: "%s | Indonesia Epic",
  },
  description: "Real-time Indonesian tour departures across volcanic highlands, marine parks, and cultural islands.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${montserrat.variable} ${caveat.variable}`}
      suppressHydrationWarning
    >
      <head>
        <style id="app-theme" dangerouslySetInnerHTML={{ __html: themeCssVariablesText }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
