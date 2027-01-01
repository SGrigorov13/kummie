import { contentLocale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { ArticleList } from "@/components/ArticleView";
import { ContentLangNote } from "@/components/StaffText";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { contentAlternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: "Chingu Desk",
    description: t(locale, "teenNote"),
    alternates: contentAlternates(locale, "/teen"),
  };
}

/**
 * Chingu Desk (KUMMIE Teen, D-088): articles only. No comments, profiles, polls, countdowns,
 * promo bar or pressure language, and nothing that identifies the young contributor.
 */
export default async function TeenPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const content = contentLocale(locale);
  const list = await tryCatalogue(() =>
    catalogue.listArticles({ section: "teen", locale: content, limit: 50 }),
  );
  return (
    <div className="wrap section">
      <h1>Chingu Desk</h1>
      <ContentLangNote locale={locale} />
      <div lang={content}>
        <p className="lede">{t(content, "teenNote")}</p>
        {list === null ? (
          <p className="notice">{t(content, "shop.offline")}</p>
        ) : list.items.length === 0 ? (
          <p>{t(content, "article.empty")}</p>
        ) : (
          <ArticleList items={list.items} locale={locale} />
        )}
      </div>
    </div>
  );
}
