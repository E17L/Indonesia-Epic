import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ScrollRevealObserver } from "@/components/b2c/ScrollRevealObserver";
import { StorefrontFooter } from "@/components/b2c/StorefrontFooter";
import { StorefrontHeader } from "@/components/b2c/StorefrontHeader";
import { routing } from "@/i18n/routing";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function StorefrontLocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div lang={locale}>
        <ScrollRevealObserver />
        <a href="#main-content" className="skip-link">
          {locale === "id" ? "Lewati ke konten utama" : "Skip to main content"}
        </a>
        <StorefrontHeader />
        <div id="main-content">{children}</div>
        <StorefrontFooter />
      </div>
    </NextIntlClientProvider>
  );
}
