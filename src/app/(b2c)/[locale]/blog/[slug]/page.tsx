import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import {
  getBlogPostDetailData,
  listLocalizedBlogParams,
} from "@/server/services/storefront-service";

export const revalidate = 3600;

export async function generateStaticParams() {
  return listLocalizedBlogParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const data = await getBlogPostDetailData(slug, locale);
  if (!data) return {};
  return {
    title: data.post.title,
    description: data.post.excerpt,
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

  const [t, data] = await Promise.all([
    getTranslations("blog"),
    getBlogPostDetailData(slug, locale as AppLocale),
  ]);

  if (!data) notFound();
  const { post, formattedPublishedDate } = data;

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
            {t("byAuthor", { author: post.authorName })} · {formattedPublishedDate}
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
          <p className="prose-back">
            <Link href="/blog" className="section-link">
              ← {t("backToJournal")}
            </Link>
          </p>
        </div>
      </article>
    </main>
  );
}
