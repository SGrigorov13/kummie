/**
 * Concerts and tours (D14, document 2 step 2.6): European dates entered by staff from official
 * sources. Without a source and the day it was checked nothing is published. Pure rules only.
 */
import { zonedTime } from "./batches";
import { BUSINESS_TIME_ZONE, businessDay } from "./kummies";
import type { Localized } from "./types";

/** A closed list. Hot pink is not among the colours: it belongs to `isLimited` only. */
export const CONCERT_STATUSES = ["announced", "on_sale", "sold_out", "postponed", "cancelled"] as const;
export type ConcertStatus = (typeof CONCERT_STATUSES)[number];

export const SALE_KINDS = ["fan_club", "presale", "general"] as const;
export type SaleKind = (typeof SALE_KINDS)[number];

/** Whose website the date comes from. */
export const CONCERT_SOURCES = ["agency", "group", "seller"] as const;
export type ConcertSource = (typeof CONCERT_SOURCES)[number];

/** Europe only (owner, 01.01.2027), with the time zone where the concert halls are. */
export const CONCERT_ZONES = {
  AT: "Europe/Vienna",
  BE: "Europe/Brussels",
  BG: "Europe/Sofia",
  CH: "Europe/Zurich",
  CZ: "Europe/Prague",
  DE: "Europe/Berlin",
  DK: "Europe/Copenhagen",
  EE: "Europe/Tallinn",
  ES: "Europe/Madrid",
  FI: "Europe/Helsinki",
  FR: "Europe/Paris",
  GB: "Europe/London",
  GR: "Europe/Athens",
  HR: "Europe/Zagreb",
  HU: "Europe/Budapest",
  IE: "Europe/Dublin",
  IT: "Europe/Rome",
  LT: "Europe/Vilnius",
  LV: "Europe/Riga",
  NL: "Europe/Amsterdam",
  NO: "Europe/Oslo",
  PL: "Europe/Warsaw",
  PT: "Europe/Lisbon",
  RO: "Europe/Bucharest",
  RS: "Europe/Belgrade",
  SE: "Europe/Stockholm",
  SI: "Europe/Ljubljana",
  SK: "Europe/Bratislava",
} as const;
export type ConcertCountry = keyof typeof CONCERT_ZONES;
export const CONCERT_COUNTRIES = Object.keys(CONCERT_ZONES) as ConcertCountry[];

/** Quick buttons on the page, in this order; the rest are in the list. */
export const CONCERT_QUICK_COUNTRIES: readonly ConcertCountry[] = ["BG", "RO", "GR", "PL", "DE", "FR"];

export const HTTPS_URL = /^https:\/\/[^\s<>"]+\.[^\s<>"]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function realDay(iso: string): boolean {
  if (!DAY.test(iso)) return false;
  const at = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(iso);
}

/** The moment a concert starts; null while the hour is not known. */
export function concertStart(date: { date: string; time: string | null; country: ConcertCountry }) {
  if (!date.time) return null;
  const [y, m, d] = date.date.split("-").map(Number) as [number, number, number];
  const [hour, minute] = date.time.split(":").map(Number) as [number, number];
  return zonedTime(CONCERT_ZONES[date.country], y, m, d, hour, minute);
}

/** "HH:MM" in Bulgaria (the same in Romania and Greece) at the concert's start. */
export function concertTimeAtHome(date: { date: string; time: string | null; country: ConcertCountry }) {
  const start = concertStart(date);
  return (
    start &&
    new Intl.DateTimeFormat("en-GB", {
      timeZone: BUSINESS_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(start)
  );
}

/** When tickets go on sale: day and Bulgarian hour. */
export type ConcertSale = { kind: SaleKind; date: string; time: string };

export function saleStart(sale: ConcertSale): Date {
  const [y, m, d] = sale.date.split("-").map(Number) as [number, number, number];
  const [hour, minute] = sale.time.split(":").map(Number) as [number, number];
  return zonedTime(BUSINESS_TIME_ZONE, y, m, d, hour, minute);
}

/** The next sale that has not opened yet. */
export function nextSale<S extends ConcertSale>(sales: readonly S[], now: Date): S | null {
  return (
    sales
      .filter((s) => saleStart(s) > now)
      .toSorted((a, b) => saleStart(a).getTime() - saleStart(b).getTime())[0] ?? null
  );
}

type Sourced = { sourceKind: ConcertSource; sourceUrl: string; checkedOn: string | null };

export type TourDateDraft = Sourced & {
  date: string;
  /** "HH:MM" local time, when known. */
  time: string | null;
  country: ConcertCountry;
  city: Localized;
  venue: string;
  status: ConcertStatus;
  tickets: readonly { name: string; url: string }[];
  sales: readonly ConcertSale[];
};

export type TourDraft = Sourced & { groupId: string; name: Localized; dates: readonly TourDateDraft[] };

export type TourProblem = {
  code:
    | "missing_group"
    | "missing_name"
    | "no_dates"
    | "bad_date"
    | "bad_time"
    | "missing_city"
    | "missing_venue"
    | "missing_tickets"
    | "bad_ticket"
    | "bad_sale"
    | "bad_source_url"
    | "not_checked";
  locale?: "bg" | "en";
  /** Which date of the tour, from 1. */
  row?: number;
};

const sourceProblems = (entry: Sourced, today: string): TourProblem[] => [
  ...(HTTPS_URL.test(entry.sourceUrl) ? [] : [{ code: "bad_source_url" as const }]),
  ...(entry.checkedOn && realDay(entry.checkedOn) && entry.checkedOn <= today
    ? []
    : [{ code: "not_checked" as const }]),
];

const inBoth = (code: "missing_name" | "missing_city", value: Localized): TourProblem[] =>
  (["bg", "en"] as const).filter((l) => !value[l].trim()).map((locale) => ({ code, locale }));

/** What stops a tour from being published. Romanian is optional: the page shows English instead. */
export function tourProblems(tour: TourDraft, now = new Date()): TourProblem[] {
  const today = businessDay(now);
  return [
    ...(tour.groupId ? [] : [{ code: "missing_group" as const }]),
    ...inBoth("missing_name", tour.name),
    ...sourceProblems(tour, today),
    ...(tour.dates.length ? [] : [{ code: "no_dates" as const }]),
    ...tour.dates.flatMap((d, i) =>
      [
        ...(realDay(d.date) ? [] : [{ code: "bad_date" as const }]),
        ...(d.time === null || TIME.test(d.time) ? [] : [{ code: "bad_time" as const }]),
        ...inBoth("missing_city", d.city),
        ...(d.venue.trim() ? [] : [{ code: "missing_venue" as const }]),
        // "В продажба" without the seller's link would send people nowhere.
        ...(d.status === "on_sale" && d.tickets.length === 0 ? [{ code: "missing_tickets" as const }] : []),
        ...(d.tickets.every((s) => s.name.trim() && HTTPS_URL.test(s.url))
          ? []
          : [{ code: "bad_ticket" as const }]),
        ...(d.sales.every((s) => realDay(s.date) && TIME.test(s.time))
          ? []
          : [{ code: "bad_sale" as const }]),
        ...sourceProblems(d, today),
      ].map((p) => ({ ...p, row: i + 1 })),
    ),
  ];
}

/** What followers plan by. */
export type Followed = Pick<TourDateDraft, "date" | "time" | "country" | "city" | "venue" | "status">;
export type AnnouncedDate = Followed & { id: string };

/**
 * Dates followers hear about after a published tour is saved: new ones, and those with another day,
 * hour, place or status. Past dates are not news.
 */
export function changedDates<T extends Followed & { id: string }>(
  before: readonly (Followed & { id: string })[],
  after: readonly T[],
  today: string,
): T[] {
  const facts = (d: Followed) =>
    [d.date, d.time, d.country, d.city.en.trim(), d.venue.trim(), d.status].join("|");
  return after.filter((d) => {
    if (d.date < today) return false;
    const old = before.find((b) => b.id === d.id);
    return !old || facts(old) !== facts(d);
  });
}

/** A file for the phone's calendar (RFC 5545), made without any outside service. */
export function concertIcs(input: {
  id: string;
  date: string;
  time: string | null;
  country: ConcertCountry;
  title: string;
  place: string;
  note: string;
  url: string;
  status: ConcertStatus;
  updatedAt: Date;
}): string {
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const start = concertStart(input);
  const state =
    input.status === "cancelled" ? "CANCELLED" : input.status === "postponed" ? "TENTATIVE" : "CONFIRMED";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KUMMIE//Concerts//EN",
    "BEGIN:VEVENT",
    `UID:concert-${input.id}@kummie.eu`,
    `DTSTAMP:${stamp(input.updatedAt)}`,
    // No hour yet: a whole-day entry, never an invented time.
    start ? `DTSTART:${stamp(start)}` : `DTSTART;VALUE=DATE:${input.date.replaceAll("-", "")}`,
    `SUMMARY:${text(input.title)}`,
    `LOCATION:${text(input.place)}`,
    `DESCRIPTION:${text(input.note)}`,
    `URL:${input.url}`,
    `STATUS:${state}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(foldLine)
    .join("\r\n");
}

/** Lines over 75 bytes continue on the next one after a space (RFC 5545, 3.1). */
function foldLine(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let current = "";
  for (const char of line) {
    if (bytes(current + char) > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
    }
    current += char;
  }
  return [...out, current].join("\r\n ");
}
