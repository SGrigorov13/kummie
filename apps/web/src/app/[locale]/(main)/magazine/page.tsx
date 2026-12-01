import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { ArticleList } from "@/components/ArticleView";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { href, localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: t(locale, "magazine"),
    description: t(locale, "magazineLead"),
    alternates: alternates(locale, "/magazine"),
  };
}

/** KUMMIE Magazine: the published articles, newest first (written in Admin → Съдържание). */
export default async function MagazinePage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const list = await tryCatalogue(() => catalogue.listArticles({ section: "magazine", locale, limit: 50 }));
  return (
    <div className="wrap section">
      <h1>{t(locale, "magazine")}</h1>
      <p className="muted">{t(locale, "magazineLead")}</p>
      {list === null ? (
        <p className="notice">{t(locale, "shop.offline")}</p>
      ) : list.items.length === 0 ? (
        <p>{t(locale, "article.empty")}</p>
      ) : (
        <ArticleList items={list.items} locale={locale} />
      )}
      <p>
        <Link href={href(locale, "/calendar")}>{t(locale, "calendar")}</Link>
      </p>
    </div>
  );
}
