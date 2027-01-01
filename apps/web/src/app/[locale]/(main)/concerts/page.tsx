import { Star } from "@kummie/brand/react";
import type { ConcertDate } from "@kummie/contracts";
import { CONCERT_QUICK_COUNTRIES, localized, type Locale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { ConcertRow, ConcertRows, datePart } from "@/components/ConcertRow";
import { JsonLd } from "@/components/JsonLd";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { groupBy } from "@/lib/group-by";
import { href, localeParam } from "@/lib/paths";
import { alternates, breadcrumbs, shareCard } from "@/lib/seo";
import { ConcertFilter } from "./ConcertFilter";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  const title = t(locale, "concert.title");
  const description = t(locale, "concert.lede");
  return {
    title,
    description,
    alternates: alternates(locale, "/concerts"),
    ...shareCard({ locale, title, description, path: "/concerts" }),
  };
}

const short = (iso: string) => iso.slice(5).split("-").toReversed().join(".");

/** A violet card with the brand star: no pictures of artists, no posters. */
function TourCard({ dates, locale }: { dates: readonly ConcertDate[]; locale: Locale }) {
  const [first] = dates;
  const last = dates.at(-1);
  if (!first || !last) return null;
  const name = localized(first.tourName, locale);
  return (
    <Link href={href(locale, `/concerts/${first.tourSlug}`)} className="tour-card on-violet">
      <Star className="tour-card__star" />
      <span className="label">{first.groupName}</span>
      <strong className="tour-card__name" lang={name.lang}>
        {name.text}
      </strong>
      <span>
        {t(locale, "concert.tourMeta", {
          n: dates.length,
          period: first === last ? short(first.date) : `${short(first.date)}–${short(last.date)}`,
        })}
      </span>
      <span className="tour-card__go">{t(locale, "concert.toTour")} →</span>
    </Link>
  );
}

/** Concerts and tours in Europe (D14): only published dates, each with its official source. */
export default async function ConcertsPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const [upcoming, past] = await Promise.all([
    tryCatalogue(() => catalogue.listConcerts()),
    tryCatalogue(() => catalogue.listConcerts(true)),
  ]);
  const items = upcoming?.items ?? [];
  const tours = groupBy(items, (c) => c.tourSlug);
  const countries = new Set([...CONCERT_QUICK_COUNTRIES, ...items.map((c) => c.country)]);
  const crumbs = [
    { name: "KUMMIE", path: href(locale) },
    { name: t(locale, "concert.title"), path: href(locale, "/concerts") },
  ];
  return (
    <div className="wrap section">
      <JsonLd data={breadcrumbs(crumbs)} />
      <Breadcrumbs items={crumbs} locale={locale} />
      <h1>{t(locale, "concert.title")}</h1>
      <p className="lede">{t(locale, "concert.lede")}</p>
      <p className="notice">{t(locale, "concert.sourceNote")}</p>
      {upcoming === null ? <p className="notice">{t(locale, "shop.offline")}</p> : null}
      {upcoming && items.length === 0 ? (
        <div className="panel">
          <p>{t(locale, "concert.none")}</p>
          <Link href={href(locale, "/groups")}>{t(locale, "groups")}</Link>
        </div>
      ) : null}
      {items.length > 0 ? (
        <>
          <h2>{t(locale, "concert.tours")}</h2>
          <div className="tour-cards">
            {[...tours].map(([slug, dates]) => (
              <TourCard key={slug} dates={dates} locale={locale} />
            ))}
          </div>
          <h2>{t(locale, "concert.dates")}</h2>
          <ConcertFilter
            countries={[...countries].map((code) => ({ code, name: t(locale, `country.${code}`) }))}
            items={items.map((c) => ({
              id: c.id,
              tour: c.tourSlug,
              country: c.country,
              groupId: c.groupId,
              groupName: c.groupName,
              month: c.date.slice(0, 7),
              monthName: datePart(c.date, locale, { month: "long", year: "numeric" }),
              onSale: c.status === "on_sale",
              row: <ConcertRow concert={c} locale={locale} />,
            }))}
          />
        </>
      ) : null}
      {past && past.items.length > 0 ? (
        <>
          <h2>{t(locale, "concert.archive")}</h2>
          <ConcertRows items={past.items} locale={locale} past />
        </>
      ) : null}
    </div>
  );
}
