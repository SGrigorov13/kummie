import { contentLocale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { ComebackList } from "@/components/ComebackList";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "calendar"), alternates: alternates(locale, "/calendar") };
}

/**
 * The comeback calendar (M4 part 2): entries published by staff, each with its source; upcoming
 * first, then the archive. Dates are never invented (CLAUDE.md).
 */
export default async function CalendarPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const [upcoming, past] = await Promise.all([
    tryCatalogue(() => catalogue.listComebacks(contentLocale(locale))),
    tryCatalogue(() => catalogue.listComebacks(contentLocale(locale), true)),
  ]);
  return (
    <div className="wrap section">
      <h1>{t(locale, "calendar")}</h1>
      <p className="notice">{t(locale, "calendarNote")}</p>
      {upcoming === null ? <p className="notice">{t(locale, "shop.offline")}</p> : null}
      <h2>{t(locale, "comeback.upcoming")}</h2>
      <ComebackList items={upcoming?.items ?? []} locale={locale} />
      {past && past.items.length > 0 ? (
        <>
          <h2>{t(locale, "comeback.past")}</h2>
          <ComebackList items={past.items} locale={locale} />
        </>
      ) : null}
    </div>
  );
}
