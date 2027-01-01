import { contentLocale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentLangNote } from "@/components/StaffText";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { contentAlternates, shareCard } from "@/lib/seo";
import { QuizRunner } from "./QuizRunner";

type Props = { params: Promise<{ locale: string; id: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

const ID = /^[0-9a-f-]{36}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, id } = await params;
  const locale = localeParam(raw);
  if (!ID.test(id)) return {};
  const quiz = await tryCatalogue(() => catalogue.getQuiz(id, contentLocale(locale)));
  if (!quiz) return {};
  return {
    title: quiz.title,
    description: quiz.intro,
    alternates: contentAlternates(locale, `/magazine/quiz/${id}`),
    ...shareCard({
      locale: contentLocale(locale),
      title: quiz.title,
      description: quiz.intro,
      path: `/magazine/quiz/${id}`,
    }),
  };
}

/** A Magazine quiz page (M4 part 4): never on Chingu Desk; nothing about the reader is stored. */
export default async function QuizPage({ params }: Props) {
  const { locale: raw, id } = await params;
  const locale = localeParam(raw);
  if (!ID.test(id)) notFound();
  const quiz = await tryCatalogue(() => catalogue.getQuiz(id, contentLocale(locale)));
  if (!quiz) return <p className="wrap section notice">{t(locale, "shop.offline")}</p>;
  return (
    <div className="wrap section narrow">
      <ContentLangNote locale={locale} />
      <div lang={contentLocale(locale)}>
        <p className="label">{t(locale, "quiz.list")}</p>
        <h1>{quiz.title}</h1>
        <QuizRunner quiz={quiz} />
      </div>
    </div>
  );
}
