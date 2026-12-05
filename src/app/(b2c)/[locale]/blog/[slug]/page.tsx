import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { getPublishedBlogPostBySlug, listPublishedBlogPosts } from "@/server/cms/wordpress-client";

export const revalidate = 3600;

export async function generateStaticParams() {
  const items: Array<{ locale: string; slug: string }> = [];
  for (const locale of routing.locales) {
    const posts = await listPublishedBlogPosts(locale);
    for (const p of posts) {
      items.push({ locale, slug: p.slug });
    }
  }
  return items;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const post = await getPublishedBlogPostBySlug(slug, locale);
  if (!post) return {};
  return {
    title: post.title,
    description: post.excerpt,
    alternates: {
      languages: { en: `/en/blog/${slug}`, id: `/id/blog/${slug}` },
    },
  };
}

export default async function BlogPostDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const appLocale = locale as AppLocale;
  const [t, post] = await Promise.all([
    getTranslations("blog"),
    getPublishedBlogPostBySlug(slug, appLocale),
  ]);

  if (!post) notFound();

  const formattedDate = new Intl.DateTimeFormat(appLocale === "id" ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(post.publishedAt));

  return (
    <main>
      <div className="page-header">
        <div className="container prose">
          <div className="badge-row">
            <span className="badge badge-brand">{post.category}</span>
            <span className="badge">{t("readingTime", { minutes: post.readingMinutes })}</span>
          </div>
          <h1>{post.title}</h1>
          <p>
            {t("byAuthor", { author: post.authorName })} · {formattedDate}
          </p>
        </div>
      </div>

      <article className="section">
        <div className="container prose">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.coverImage.url}
            alt={post.coverImage.alt}
            width={post.coverImage.width}
            height={post.coverImage.height}
            className="detail-hero-img"
          />
          {/* Sanitized server-side via sanitizeCmsHtml() before returning from wordpress-client */}
          <div dangerouslySetInnerHTML={{ __html: post.contentHtml }} />
          <p style={{ marginTop: "2.5rem" }}>
            <Link href="/blog" className="section-link">
              ← {t("backToJournal")}
            </Link>
          </p>
        </div>
      </article>
    </main>
  );
}
