import type { AdminTour, AdminTourList, ConcertDate, TourInput, TourPage } from "@kummie/contracts";
import {
  businessDay,
  changedDates,
  concertIcs,
  concertTimeAtHome,
  localized,
  nextSale,
  nextSendTime,
  saleStart,
  slugify,
  tourProblems,
  type AnnouncedDate,
} from "@kummie/core";
import { t, type Locale } from "@kummie/i18n";
import { and, asc, desc, eq, gte, inArray, lt, notInArray } from "drizzle-orm";
import type { Database } from "../db/client";
import { groups, tourDates, tours } from "../db/schema";
import { followerCount, followers } from "../groups/followers";
import { enqueue } from "../jobs/outbox";
import type { Tx } from "../shop/basics";

export class TourError extends Error {
  constructor(
    readonly code: "not_found" | "has_problems" | "admin_only",
    message: string,
    readonly problems: AdminTour["problems"] = [],
  ) {
    super(message);
    this.name = "TourError";
  }
}

type TourRow = typeof tours.$inferSelect;
type DateRow = typeof tourDates.$inferSelect;
type Db = Database | Tx;
/** Who saves; only the role "admin" may change what visitors see. */
export type Editor = { id: string; role: string } | null;

// ---------------------------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------------------------

function toConcertDate(
  row: DateRow,
  tour: Pick<TourRow, "slug" | "name" | "groupId">,
  groupName: string,
  now: Date,
): ConcertDate {
  return {
    id: row.id,
    tourSlug: tour.slug,
    tourName: tour.name,
    groupId: tour.groupId,
    groupName,
    date: row.date,
    time: row.time,
    homeTime: concertTimeAtHome(row),
    country: row.country,
    city: row.city,
    venue: row.venue,
    address: row.address,
    status: row.status,
    tickets: row.tickets,
    nextSale: nextSale(row.sales, now),
    sourceKind: row.sourceKind,
    sourceUrl: row.sourceUrl,
    checkedOn: row.checkedOn ?? "",
  };
}

/** Dates of published tours: upcoming from today (Bulgarian day), or the last past ones. */
export async function listConcerts(
  db: Database,
  query: { past: boolean; groupId?: string; limit?: number },
  now = new Date(),
): Promise<ConcertDate[]> {
  const today = businessDay(now);
  const rows = await db
    .select({ date: tourDates, tour: tours, groupName: groups.name })
    .from(tourDates)
    .innerJoin(tours, eq(tours.id, tourDates.tourId))
    .innerJoin(groups, eq(groups.id, tours.groupId))
    .where(
      and(
        eq(tours.status, "published"),
        query.past ? lt(tourDates.date, today) : gte(tourDates.date, today),
        query.groupId ? eq(tours.groupId, query.groupId) : undefined,
      ),
    )
    .orderBy(query.past ? desc(tourDates.date) : asc(tourDates.date), asc(tourDates.time), asc(tourDates.id))
    .limit(query.limit ?? (query.past ? 30 : 300));
  return rows.map((r) => toConcertDate(r.date, r.tour, r.groupName, now));
}

const datesOf = (db: Db, tourId: string) =>
  db
    .select()
    .from(tourDates)
    .where(eq(tourDates.tourId, tourId))
    .orderBy(asc(tourDates.date), asc(tourDates.time), asc(tourDates.id));

export async function tourPage(db: Database, slug: string, now = new Date()): Promise<TourPage | null> {
  const [row] = await db
    .select({ tour: tours, groupName: groups.name, editorialCheck: groups.editorialCheck })
    .from(tours)
    .innerJoin(groups, eq(groups.id, tours.groupId))
    .where(and(eq(tours.slug, slug), eq(tours.status, "published")));
  if (!row) return null;
  const { tour } = row;
  const rows = await datesOf(db, tour.id);
  const today = businessDay(now);
  const sales = new Map(
    rows.filter((d) => d.date >= today).flatMap((d) => d.sales.map((s) => [JSON.stringify(s), s] as const)),
  );
  return {
    slug: tour.slug,
    name: tour.name,
    groupId: tour.groupId,
    groupName: row.groupName,
    groupPage: !row.editorialCheck,
    description: tour.description,
    prices: tour.prices,
    sourceKind: tour.sourceKind,
    sourceUrl: tour.sourceUrl,
    checkedOn: tour.checkedOn ?? "",
    dates: rows.map((d) => toConcertDate(d, tour, row.groupName, now)),
    sales: [...sales.values()].toSorted((a, b) => saleStart(a).getTime() - saleStart(b).getTime()),
  };
}

/** The calendar file of one published date. */
export async function concertFile(db: Database, id: string, locale: Locale, webUrl: string) {
  const [row] = await db
    .select({ date: tourDates, tour: tours, groupName: groups.name })
    .from(tourDates)
    .innerJoin(tours, eq(tours.id, tourDates.tourId))
    .innerJoin(groups, eq(groups.id, tours.groupId))
    .where(and(eq(tourDates.id, id), eq(tours.status, "published")));
  if (!row) return null;
  const { date, tour } = row;
  const city = localized(date.city, locale).text;
  return concertIcs({
    ...date,
    title: `${row.groupName}: ${localized(tour.name, locale).text}, ${city}`,
    place: [date.venue, date.address, city].filter(Boolean).join(", "),
    note: t(locale, "concert.source", {
      s: t(locale, `concert.source.${date.sourceKind}`),
      d: dayText(date.checkedOn ?? ""),
    }),
    url: `${webUrl.replace(/\/$/, "")}/${locale}/concerts/${tour.slug}`,
    updatedAt: date.updatedAt ?? date.createdAt,
  });
}

// ---------------------------------------------------------------------------------------------
// E-mails to followers
// ---------------------------------------------------------------------------------------------

const dayText = (iso: string) => iso.split("-").toReversed().join(".");

/** "14.02.2027, 20:00 · Берлин, Arena · В продажба" */
function dateLine(row: DateRow, locale: Locale) {
  return [
    row.time ? `${dayText(row.date)}, ${row.time}` : dayText(row.date),
    `${localized(row.city, locale).text}, ${row.venue}`,
    t(locale, `concert.status.${row.status}`),
  ].join(" · ");
}

/**
 * One e-mail per member: when the tour is published, and one for each later save that changes what
 * they would plan by (D-129). Never in quiet hours.
 */
async function queueTourEmails(
  tx: Tx,
  tour: TourRow,
  rows: readonly DateRow[],
  webUrl: string,
  correction: number,
  now: Date,
) {
  if (rows.length === 0) return;
  const [group] = await tx.select({ name: groups.name }).from(groups).where(eq(groups.id, tour.groupId));
  const runAt = nextSendTime(now);
  for (const member of await followers(tx, tour.groupId)) {
    const locale = member.locale;
    const site = `${webUrl.replace(/\/$/, "")}/${locale}`;
    const values = {
      name: member.name,
      group: group?.name ?? "",
      tour: localized(tour.name, locale).text,
      dates: rows.map((r) => dateLine(r, locale)).join("\n"),
      source: t(locale, `concert.source.${tour.sourceKind}`),
      sourceUrl: tour.sourceUrl,
      link: `${site}/concerts/${tour.slug}`,
    };
    const key = correction
      ? `tour-fix:${tour.id}:${correction}:${member.id}`
      : `tour:${tour.id}:${member.id}`;
    await enqueue(
      tx,
      "email",
      {
        to: member.email,
        subject: t(locale, correction ? "email.tourFix.subject" : "email.tour.subject", values),
        text: [
          t(locale, correction ? "email.tourFix.body" : "email.tour.body", values),
          "",
          t(locale, "email.signoff", { site }),
        ].join("\n"),
        locale,
        category: "marketing",
        idempotencyKey: key,
      },
      key,
      runAt,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Admin → Концерти
// ---------------------------------------------------------------------------------------------

async function load(db: Db, id: string) {
  const [row] = await db.select().from(tours).where(eq(tours.id, id));
  if (!row) throw new TourError("not_found", "No such tour");
  return row;
}

async function toAdmin(db: Database, row: TourRow, now = new Date()): Promise<AdminTour> {
  const [group] = await db.select({ name: groups.name }).from(groups).where(eq(groups.id, row.groupId));
  const dates = await datesOf(db, row.id);
  return {
    id: row.id,
    slug: row.slug,
    groupId: row.groupId,
    groupName: group?.name ?? row.groupId,
    name: row.name,
    description: row.description,
    prices: row.prices,
    sourceKind: row.sourceKind,
    sourceUrl: row.sourceUrl,
    checkedOn: row.checkedOn,
    status: row.status,
    review: row.review,
    updatedAt: row.updatedAt?.toISOString() ?? null,
    corrections: row.corrections,
    followers: await followerCount(db, row.groupId),
    dates: dates.map(({ createdAt: _created, updatedAt: _updated, tourId: _tour, ...d }) => d),
    problems: tourProblems({ ...row, dates }, now),
  };
}

export async function toursForStaff(db: Database): Promise<AdminTourList> {
  const rows = await db.select().from(tours).orderBy(desc(tours.createdAt)).limit(100);
  return { items: await Promise.all(rows.map((r) => toAdmin(db, r))) };
}

async function freeSlug(db: Database, input: TourInput) {
  const base = slugify(`${input.groupId} ${input.name.en || input.name.bg}`).slice(0, 70) || "tour";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const [taken] = await db.select({ id: tours.id }).from(tours).where(eq(tours.slug, slug));
    if (!taken) return slug;
  }
}

const textOrNull = (value: TourInput["name"] | null) => (value && (value.bg || value.en) ? value : null);
const factsOf = ({ dates: _dates, ...tour }: TourInput) => ({
  ...tour,
  description: textOrNull(tour.description),
  prices: textOrNull(tour.prices),
});

async function checkGroup(db: Database, groupId: string) {
  const [g] = await db.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId));
  if (!g) throw new TourError("has_problems", "Unknown group", [{ code: "missing_group" }]);
}

/** Writes the dates as sent: known ones are updated, new ones added, missing ones removed. */
async function writeDates(tx: Tx, tourId: string, dates: TourInput["dates"], now: Date) {
  const known = new Set((await datesOf(tx, tourId)).map((d) => d.id));
  const kept = dates.flatMap((d) => (d.id && known.has(d.id) ? [d.id] : []));
  await tx
    .delete(tourDates)
    .where(and(eq(tourDates.tourId, tourId), kept.length ? notInArray(tourDates.id, kept) : undefined));
  for (const { id, ...values } of dates) {
    const time = values.time?.trim() ? values.time : null;
    if (id && known.has(id))
      await tx
        .update(tourDates)
        .set({ ...values, time, updatedAt: now })
        .where(eq(tourDates.id, id));
    else await tx.insert(tourDates).values({ ...values, time, tourId });
  }
}

export async function createTour(db: Database, input: TourInput, editor: Editor, now = new Date()) {
  await checkGroup(db, input.groupId);
  const slug = await freeSlug(db, input);
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(tours)
      .values({ ...factsOf(input), slug, updatedBy: editor?.id ?? null })
      .returning({ id: tours.id });
    if (!row) throw new Error("tour not created");
    await writeDates(tx, row.id, input.dates, now);
    return row.id;
  });
  return toAdmin(db, await load(db, id), now);
}

/**
 * Saves a tour with all its dates. A published one is changed only by an admin, must stay complete,
 * and followers get one e-mail with the dates that are new or different.
 */
export async function saveTour(
  db: Database,
  id: string,
  input: TourInput,
  editor: Editor,
  webUrl: string,
  now = new Date(),
) {
  const row = await load(db, id);
  await checkGroup(db, input.groupId);
  const live = row.status === "published";
  if (live && editor?.role !== "admin")
    throw new TourError("admin_only", "Only an admin changes a published tour");
  const problems = tourProblems(input, now);
  if (live && problems.length)
    throw new TourError("has_problems", "A published tour must stay complete", problems);
  await db.transaction(async (tx) => {
    const before = await datesOf(tx, id);
    await writeDates(tx, id, input.dates, now);
    const after = await datesOf(tx, id);
    const changed = live ? changedDates(before, after, businessDay(now)) : [];
    const [updated] = await tx
      .update(tours)
      .set({
        ...factsOf(input),
        corrections: changed.length ? row.corrections + 1 : row.corrections,
        ...(live && { announced: announcedDates(after) }),
        updatedBy: editor?.id ?? null,
        updatedAt: now,
      })
      .where(eq(tours.id, id))
      .returning();
    if (updated) await queueTourEmails(tx, updated, changed, webUrl, updated.corrections, now);
  });
  return toAdmin(db, await load(db, id), now);
}

/** "Изпрати за проверка"; a note it was returned with is marked as dealt with (D-127). */
export async function submitTour(db: Database, id: string, now = new Date()) {
  const { review } = await load(db, id);
  await db
    .update(tours)
    .set({ status: "review", ...(review && { review: { ...review, fixedAt: now.toISOString() } }) })
    .where(and(eq(tours.id, id), eq(tours.status, "draft")));
  return toAdmin(db, await load(db, id), now);
}

/** The facts followers hear about, as they are now. */
const announcedDates = (dates: readonly DateRow[]): AnnouncedDate[] =>
  dates.map(({ id, date, time, country, city, venue, status }) => ({
    id,
    date,
    time,
    country,
    city,
    venue,
    status,
  }));

/**
 * Publishes the tour and e-mails the group's followers once. Taken down and published again, they
 * hear only about dates that are new or different since the last e-mail.
 */
export async function publishTour(
  db: Database,
  id: string,
  editor: Editor,
  webUrl: string,
  now = new Date(),
) {
  const row = await load(db, id);
  const dates = await datesOf(db, id);
  const problems = tourProblems({ ...row, dates }, now);
  if (problems.length) throw new TourError("has_problems", "The tour is not complete", problems);
  const today = businessDay(now);
  const again = row.announced !== null;
  const news = row.announced
    ? changedDates(row.announced, dates, today)
    : dates.filter((d) => d.date >= today && d.status !== "cancelled");
  const corrections = row.corrections + (again && news.length ? 1 : 0);
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(tours)
      .set({
        status: "published",
        announced: announcedDates(dates),
        corrections,
        review: null,
        publishedAt: row.publishedAt ?? now,
        updatedBy: editor?.id ?? null,
        updatedAt: now,
      })
      .where(and(eq(tours.id, id), inArray(tours.status, ["draft", "review"])))
      .returning();
    if (updated) await queueTourEmails(tx, updated, news, webUrl, again ? corrections : 0, now);
  });
  return toAdmin(db, await load(db, id), now);
}

/** Takes the tour off the site, with a note on what to change when it is returned (D-127); no e-mail. */
export async function withdrawTour(db: Database, id: string, note: string | null, now = new Date()) {
  const row = await load(db, id);
  await db
    .update(tours)
    .set({
      status: "draft",
      review: note ? { note, returnedAt: now.toISOString(), fixedAt: null } : row.review,
    })
    .where(eq(tours.id, id));
  return toAdmin(db, await load(db, id), now);
}
