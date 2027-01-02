import type { ConcertDate } from "@kummie/contracts";
import { INTL_LOCALE, localized, type Locale, type Localized } from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import { href } from "@/lib/paths";

const PUBLIC_API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/** "2027-02-14" → "14.02.2027". */
export const concertDay = (iso: string) => iso.split("-").toReversed().join(".");

/** Part of a date as text. Dates are days, not moments, so UTC keeps them as entered. */
export const datePart = (iso: string, locale: Locale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { ...options, timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** A name in the visitor's language, or in English marked as such. */
function Name({ value, locale }: { value: Localized; locale: Locale }) {
  const { text, lang } = localized(value, locale);
  return lang === locale ? text : <span lang={lang}>{text}</span>;
}

/** To an official seller or source: a new tab, no endorsement passed on. */
export function OfficialLink({
  url,
  locale,
  className,
  children,
}: {
  url: string;
  locale: Locale;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a href={url} target="_blank" rel="nofollow noopener noreferrer" className={className}>
      {children} <span aria-hidden="true">↗</span>
      <span className="sr-only"> ({t(locale, "concert.newWindow")})</span>
    </a>
  );
}

/** What can be done about this date; nothing here says more than the source does. */
function Action({ concert, locale }: { concert: ConcertDate; locale: Locale }) {
  const { status, nextSale, tickets } = concert;
  const sellers = (className: string, label: string) =>
    tickets.map((s) => (
      <OfficialLink key={s.url} url={s.url} locale={locale} className={className}>
        {tickets.length > 1 ? `${label}: ${s.name}` : label}
      </OfficialLink>
    ));
  if (status === "on_sale") return sellers("btn btn--small", t(locale, "concert.tickets"));
  if (status === "sold_out")
    return (
      <>
        <span className="muted">{t(locale, "concert.soldNote")}</span>
        {sellers("btn btn--secondary btn--small", t(locale, "concert.toSeller"))}
      </>
    );
  if (status === "postponed") return <span className="muted">{t(locale, "concert.postponedNote")}</span>;
  if (status === "cancelled") return <span className="muted">{t(locale, "concert.cancelledNote")}</span>;
  return (
    <>
      {nextSale ? (
        <span className="muted">
          {t(locale, "concert.saleFrom", { d: concertDay(nextSale.date), t: nextSale.time })}
        </span>
      ) : null}
      <a
        className="btn btn--secondary btn--small"
        href={`${PUBLIC_API}/concerts/dates/${concert.id}/calendar.ics?locale=${locale}`}
      >
        {t(locale, "concert.addCalendar")}
      </a>
    </>
  );
}

/** One date (document 2, step 2.6): day, place, both hours, status, what to do, and the source. */
export function ConcertRow({
  concert: c,
  locale,
  showTour = true,
  past = false,
}: {
  concert: ConcertDate;
  locale: Locale;
  showTour?: boolean;
  past?: boolean;
}) {
  return (
    <article className={c.status === "cancelled" ? "concert concert--cancelled" : "concert"}>
      <time className="concert__date" dateTime={c.date}>
        <strong>{Number(c.date.slice(8))}</strong>
        {/* Three letters in all languages: the short form is "01" in Bulgarian. */}
        <span>{datePart(c.date, locale, { month: "long" }).slice(0, 3)}</span>
        <small>{past ? c.date.slice(0, 4) : datePart(c.date, locale, { weekday: "short" })}</small>
      </time>
      <div className="concert__main">
        {showTour ? (
          <p className="label">
            <Link href={href(locale, `/concerts/${c.tourSlug}`)}>
              {c.groupName} · <Name value={c.tourName} locale={locale} />
            </Link>
          </p>
        ) : null}
        <h3 className="concert__place">
          <Name value={c.city} locale={locale} />, {t(locale, `country.${c.country}`)}
        </h3>
        <p>
          {c.venue}
          {c.time ? (
            <>
              {" · "}
              <span className="concert__time">
                {c.time} {t(locale, "concert.local")}
              </span>
              {c.homeTime !== c.time ? (
                <>
                  {" · "}
                  <span className="concert__time">
                    {c.homeTime} {t(locale, "concert.inBulgaria")}
                  </span>
                </>
              ) : null}
            </>
          ) : null}
        </p>
        <p className="concert__source">
          <a href={c.sourceUrl} target="_blank" rel="nofollow noopener noreferrer">
            {t(locale, "concert.source", {
              s: t(locale, `concert.source.${c.sourceKind}`),
              d: concertDay(c.checkedOn),
            })}
          </a>
        </p>
      </div>
      <div className="concert__action">
        {/* After the day "on sale" or "sold out" is no longer true; what did not happen still is. */}
        {!past || c.status === "cancelled" || c.status === "postponed" ? (
          <span className={`concert__status concert__status--${c.status}`}>
            {t(locale, `concert.status.${c.status}`)}
          </span>
        ) : null}
        {past ? null : <Action concert={c} locale={locale} />}
      </div>
    </article>
  );
}

export function ConcertRows({
  items,
  ...rest
}: {
  items: readonly ConcertDate[];
  locale: Locale;
  showTour?: boolean;
  past?: boolean;
}) {
  return (
    <ul className="concerts">
      {items.map((c) => (
        <li key={c.id}>
          <ConcertRow concert={c} {...rest} />
        </li>
      ))}
    </ul>
  );
}
