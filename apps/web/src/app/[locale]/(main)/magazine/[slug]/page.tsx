import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/ArticleView";
import { articleMetadata, loadArticle } from "@/lib/articles";
import { localeParam } from "@/lib/paths";

type Props = { params: Promise<{ locale: string; slug: string }> };

// Rendered on first visit and refreshed every minute: new articles appear without a rebuild.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  return articleMetadata("magazine", slug, localeParam(locale));
}

export default async function MagazineArticlePage({ params }: Props) {
  const { locale: raw, slug } = await params;
  const locale = localeParam(raw);
  const article = await loadArticle("magazine", slug, locale);
  if (article === null) notFound();
  return article ? <ArticleView article={article} locale={locale} /> : <p>{t(locale, "shop.offline")}</p>;
}
