import { contentLocale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { ArticleList } from "@/components/ArticleView";
import { PollsSection } from "@/components/PollCard";
import { ContentLangNote } from "@/components/StaffText";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { href, localeParam } from "@/lib/paths";
import { contentAlternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: t(locale, "magazine"),
    description: t(locale, "magazineLead"),
    alternates: contentAlternates(locale, "/magazine"),
  };
}

/** KUMMIE Magazine: the published articles, newest first (written in Admin → Съдържание). */
export default async function MagazinePage({ params }: Props) {
  const locale = localeParam((await params).locale);
  // Articles, quizzes and polls are in Bulgarian and English; /ro/ shows the English ones (D-115).
  const content = contentLocale(locale);
  const [list, quizzes] = await Promise.all([
    tryCatalogue(() => catalogue.listArticles({ section: "magazine", locale: content, limit: 50 })),
    tryCatalogue(() => catalogue.listQuizzes(content)),
  ]);
  return (
    <div className="wrap section">
      <h1>{t(locale, "magazine")}</h1>
      <ContentLangNote locale={locale} />
      <div lang={content}>
        <p className="muted">{t(content, "magazineLead")}</p>
        {list === null ? (
          <p className="notice">{t(content, "shop.offline")}</p>
        ) : list.items.length === 0 ? (
          <p>{t(content, "article.empty")}</p>
        ) : (
          <ArticleList items={list.items} locale={locale} />
        )}
        {quizzes && quizzes.items.length > 0 ? (
          <>
            <h2>{t(content, "quiz.list")}</h2>
            <div className="list">
              {quizzes.items.map((quiz) => (
                <Link key={quiz.id} href={href(locale, `/magazine/quiz/${quiz.id}`)} className="list-row">
                  <strong>{quiz.title}</strong>
                  <span>{quiz.intro}</span>
                </Link>
              ))}
            </div>
          </>
        ) : null}
        <PollsSection />
      </div>
      <p>
        <Link href={href(locale, "/calendar")}>{t(locale, "calendar")}</Link>
      </p>
    </div>
  );
}
