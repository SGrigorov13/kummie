import type { ArticleSection } from "@kummie/contracts";
import type { Locale } from "@kummie/core";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { href } from "@/lib/paths";

const SLUG = /^[a-z0-9-]{1,120}$/;

/**
 * An article by address. The other language's address or an old one leads to the current
 * address with a permanent redirect, so shared links and language switching keep working.
 */
export async function loadArticle(section: ArticleSection, slug: string, locale: Locale) {
  if (!SLUG.test(slug)) notFound();
  const found = await tryCatalogue(() => catalogue.getArticle(section, slug, locale));
  if (found?.redirectSlug) permanentRedirect(href(locale, `/${section}/${found.redirectSlug}`));
  return found?.article ?? null;
}

export async function articleMetadata(
  section: ArticleSection,
  slug: string,
  locale: Locale,
): Promise<Metadata> {
  if (!SLUG.test(slug)) return {};
  const found = await tryCatalogue(() => catalogue.getArticle(section, slug, locale));
  const article = found?.article;
  if (!article) return {};
  return {
    title: section === "teen" ? `${article.title} · Chingu Desk` : article.title,
    description: article.lead,
    alternates: {
      canonical: href(locale, `/${section}/${article.slugs[locale]}`),
      languages: {
        bg: href("bg", `/${section}/${article.slugs.bg}`),
        en: href("en", `/${section}/${article.slugs.en}`),
      },
    },
  };
}
