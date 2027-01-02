import { Star } from "@kummie/brand/react";
import type { ConcertDate, TourPage } from "@kummie/contracts";
import { businessDay, concertStart, localized } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { concertDay, ConcertRows, OfficialLink } from "@/components/ConcertRow";
import { JsonLd } from "@/components/JsonLd";
import { ShopOnly } from "@/components/ShopOnly";
import { StaffText } from "@/components/StaffText";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { groupBy } from "@/lib/group-by";
import { href, localeParam } from "@/lib/paths";
import { absolute, alternates, breadcrumbs, shareCard } from "@/lib/seo";
import { FollowButton } from "../../groups/GroupsView";

type Props = { params: Promise<{ locale: string; slug: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

const SLUG = /^[a-z0-9-]{1,80}$/;

const period = (dates: readonly ConcertDate[]) => {
  const [first, last] = [dates[0], dates.at(-1)];
  if (!first || !last) return "";
  return first.date === last.date
    ? concertDay(first.date)
    : `${concertDay(first.date).slice(0, 5)}–${concertDay(last.date)}`;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = localeParam(raw);
  if (!SLUG.test(slug)) return {};
  const tour = await tryCatalogue(() => catalogue.getTour(slug));
  if (!tour) return {};
  const title = `${tour.groupName}: ${localized(tour.name, locale).text}`;
  const description = `${t(locale, "home.concerts")} · ${period(tour.dates)}`;
  const path = `/concerts/${slug}`;
  return {
    title,
    description,
    alternates: alternates(locale, path),
    ...shareCard({ locale, title, description, path }),
  };
}

const EVENT_STATUS: Partial<Record<ConcertDate["status"], string>> = {
  postponed: "EventPostponed",
  cancelled: "EventCancelled",
};

/** One MusicEvent; offers only when the seller says "on sale" or "sold out". */
function musicEvent(c: ConcertDate, tour: TourPage, locale: ReturnType<typeof localeParam>) {
  const city = localized(c.city, locale).text;
  const available = c.status === "on_sale" ? "InStock" : c.status === "sold_out" ? "SoldOut" : null;
  return {
    "@type": "MusicEvent",
    name: `${tour.groupName}: ${localized(tour.name, locale).text}, ${city}`,
    startDate: concertStart(c)?.toISOString() ?? c.date,
    eventStatus: `https://schema.org/${EVENT_STATUS[c.status] ?? "EventScheduled"}`,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    url: absolute(href(locale, `/concerts/${tour.slug}`)),
    performer: { "@type": "MusicGroup", name: tour.groupName },
    location: {
      "@type": "Place",
      name: c.venue,
      address: {
        "@type": "PostalAddress",
        ...(c.address ? { streetAddress: c.address } : {}),
        addressLocality: city,
        addressCountry: c.country,
      },
    },
    ...(available && c.tickets.length
      ? {
          offers: c.tickets.map((s) => ({
            "@type": "Offer",
            url: s.url,
            availability: `https://schema.org/${available}`,
            seller: { "@type": "Organization", name: s.name },
          })),
        }
      : {}),
  };
}

/** One tour (D14): dates, official sellers and when sales open. KUMMIE sells no tickets. */
export default async function TourPageView({ params }: Props) {
  const { locale: raw, slug } = await params;
  const locale = localeParam(raw);
  if (!SLUG.test(slug)) notFound();
  const tour = await tryCatalogue(() => catalogue.getTour(slug));
  if (!tour) return <p className="wrap section notice">{t(locale, "shop.offline")}</p>;
  const products = await tryCatalogue(() => catalogue.listProducts({ group: tour.groupId, pageSize: 1 }));

  const today = businessDay(new Date());
  const upcoming = tour.dates.filter((c) => c.date >= today);
  const shown = upcoming.length ? upcoming : tour.dates;
  const past = tour.dates.filter((c) => c.date < today).toReversed();
  const name = localized(tour.name, locale);
  const sellers = groupBy(
    upcoming.flatMap((c) => c.tickets.map((s) => ({ ...s, country: c.country }))),
    (s) => s.name,
  );
  const crumbs = [
    { name: "KUMMIE", path: href(locale) },
    { name: t(locale, "concert.title"), path: href(locale, "/concerts") },
    { name: `${tour.groupName}: ${name.text}`, path: href(locale, `/concerts/${tour.slug}`) },
  ];
  return (
    <>
      <JsonLd
        data={{ "@graph": [...upcoming.map((c) => musicEvent(c, tour, locale)), breadcrumbs(crumbs)] }}
      />
      <div className="wrap tour-crumbs">
        <Breadcrumbs items={crumbs} locale={locale} />
      </div>
      <section className="tour-hero on-violet">
        <div className="wrap">
          <Star className="tour-hero__star" />
          <p className="eyebrow">{tour.groupName}</p>
          <h1 lang={name.lang}>{name.text}</h1>
          <p>
            {t(locale, "home.concerts")} ·{" "}
            {t(locale, "concert.tourMeta", { n: shown.length, period: period(shown) })}
          </p>
          <p className="concert__source">
            {t(locale, "concert.officialSource")}:{" "}
            <OfficialLink url={tour.sourceUrl} locale={locale}>
              {t(locale, `concert.source.${tour.sourceKind}`)}
            </OfficialLink>{" "}
            · {concertDay(tour.checkedOn)}
          </p>
          <div className="row">
            <FollowButton groupId={tour.groupId} groupName={tour.groupName} />
            {tour.groupPage ? (
              <Link className="btn btn--secondary btn--small" href={href(locale, `/groups/${tour.groupId}`)}>
                {t(locale, "concert.groupPage")}
              </Link>
            ) : null}
          </div>
        </div>
      </section>
      <div className="wrap section">
        {tour.description ? (
          <p className="lede">
            <StaffText value={tour.description} locale={locale} />
          </p>
        ) : null}
        <h2>{t(locale, "concert.tourDates")}</h2>
        {upcoming.length > 0 ? (
          <>
            <ConcertRows items={upcoming} locale={locale} showTour={false} />
            <p className="muted">{t(locale, "concert.calendarNote")}</p>
            <h2>{t(locale, "concert.tickets")}</h2>
            <div className="tour-tickets">
              {sellers.size > 0 ? (
                <section className="panel">
                  <h3>{t(locale, "concert.sellers")}</h3>
                  <ul className="tour-sellers">
                    {[...sellers].map(([seller, links]) => {
                      const urls = [...new Set(links.map((l) => l.url))];
                      const countries = [...new Set(links.map((l) => t(locale, `country.${l.country}`)))];
                      return (
                        <li key={seller}>
                          <div>
                            <strong>{seller}</strong>
                            <span className="muted">{countries.join(", ")}</span>
                          </div>
                          {/* With a link per city the buttons are next to the dates above. */}
                          {urls.length === 1 && urls[0] ? (
                            <OfficialLink url={urls[0]} locale={locale} className="btn btn--small">
                              {t(locale, "concert.tickets")}
                            </OfficialLink>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              {tour.sales.length > 0 ? (
                <section className="panel">
                  <h3>{t(locale, "concert.sales")}</h3>
                  <ol className="tour-sales">
                    {tour.sales.map((s) => (
                      <li key={`${s.kind}${s.date}${s.time}`}>
                        <strong>{t(locale, `concert.sale.${s.kind}`)}</strong>
                        <span className="label">
                          {t(locale, "concert.saleAt", { day: concertDay(s.date), time: s.time })}
                        </span>
                        <span className="muted">{t(locale, `concert.saleNote.${s.kind}`)}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {tour.prices ? (
                <section className="panel">
                  <h3>{t(locale, "concert.prices")}</h3>
                  <p>
                    <StaffText value={tour.prices} locale={locale} />
                  </p>
                </section>
              ) : null}
            </div>
            <p className="notice">{t(locale, "concert.notUs")}</p>
          </>
        ) : (
          <p className="muted">{t(locale, "concert.none")}</p>
        )}
        {products && products.total > 0 ? (
          <ShopOnly>
            <section className="tour-shop">
              <div>
                <h2 className="h3">{t(locale, "concert.shop", { group: tour.groupName })}</h2>
                <p>{t(locale, "concert.shopText")}</p>
              </div>
              <Link className="btn btn--secondary" href={href(locale, `/shop?group=${tour.groupId}`)}>
                {t(locale, "concert.shopCta")}
              </Link>
            </section>
          </ShopOnly>
        ) : null}
        {past.length > 0 ? (
          <>
            <h2>{t(locale, "concert.archive")}</h2>
            <ConcertRows items={past} locale={locale} showTour={false} past />
          </>
        ) : null}
      </div>
    </>
  );
}
