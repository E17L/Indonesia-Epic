import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogPostCard } from "@/components/b2c/CatalogCards";
import { routing, type AppLocale } from "@/i18n/routing";
import { listPublishedBlogPosts } from "@/server/cms/wordpress-client";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "blog" });
  return {
    title: t("title"),
    description: t("subtitle"),
    alternates: { languages: { en: "/en/blog", id: "/id/blog" } },
  };
}

export default async function BlogDirectoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [t, posts] = await Promise.all([
    getTranslations("blog"),
    listPublishedBlogPosts(locale as AppLocale),
  ]);

  return (
    <main>
      <div className="page-header">
        <div className="container">
          <h1>{t("title")}</h1>
          <p>{t("subtitle")}</p>
        </div>
      </div>

      <section className="section">
        <div className="container card-grid">
          {posts.map((post) => (
            <BlogPostCard key={post.id} post={post} />
          ))}
        </div>
      </section>
    </main>
  );
}
