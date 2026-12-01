import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { ArticleList } from "@/components/ArticleView";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: "Chingu Desk",
    description: t(locale, "teenNote"),
    alternates: alternates(locale, "/teen"),
  };
}

/**
 * Chingu Desk (KUMMIE Teen, D-088): articles only. No comments, profiles, polls, countdowns,
 * promo bar or pressure language, and nothing that identifies the young contributor.
 */
export default async function TeenPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const list = await tryCatalogue(() => catalogue.listArticles({ section: "teen", locale, limit: 50 }));
  return (
    <div className="wrap section">
      <h1>Chingu Desk</h1>
      <p className="lede">{t(locale, "teenNote")}</p>
      {list === null ? (
        <p className="notice">{t(locale, "shop.offline")}</p>
      ) : list.items.length === 0 ? (
        <p>{t(locale, "article.empty")}</p>
      ) : (
        <ArticleList items={list.items} locale={locale} />
      )}
    </div>
  );
}
