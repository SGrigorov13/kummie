import type {
  AdminComeback,
  AdminComebackList,
  AdminGroup,
  AdminGroupList,
  Comeback,
  ComebackInput,
  ComebackList,
  GroupInput,
  GroupPage,
} from "@kummie/contracts";
import {
  businessDay,
  comebackMoved,
  comebackProblems,
  nextSendTime,
  contentLocale,
  type ContentLocale,
} from "@kummie/core";
import { t, type Locale } from "@kummie/i18n";
import { and, asc, desc, eq, gte, isNull, lt } from "drizzle-orm";
import { articlesForGroup } from "../articles/service";
import type { Database } from "../db/client";
import { comebacks, consents, customerLists, customers, groups } from "../db/schema";
import { enqueue } from "../jobs/outbox";
import type { Tx } from "../shop/basics";

export class GroupError extends Error {
  constructor(
    readonly code: "not_found" | "has_problems",
    message: string,
    readonly problems: { code: string; locale?: string }[] = [],
  ) {
    super(message);
    this.name = "GroupError";
  }
}

type ComebackRow = typeof comebacks.$inferSelect;
type Db = Database | Tx;

// ---------------------------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------------------------

function toComeback(
  row: ComebackRow,
  group: { name: string; editorialCheck: boolean },
  locale: ContentLocale,
): Comeback {
  return {
    id: row.id,
    groupId: row.groupId,
    groupName: group.name,
    groupPage: !group.editorialCheck,
    kind: row.kind,
    title: row.title[locale],
    date: row.date,
    time: row.time,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
  };
}

/** Published comebacks: upcoming from today (Bulgarian day), or the archive of past ones. */
export async function listComebacks(
  db: Database,
  query: { locale: ContentLocale; past: boolean; groupId?: string },
  now = new Date(),
): Promise<ComebackList> {
  const today = businessDay(now);
  const rows = await db
    .select({ comeback: comebacks, name: groups.name, editorialCheck: groups.editorialCheck })
    .from(comebacks)
    .innerJoin(groups, eq(groups.id, comebacks.groupId))
    .where(
      and(
        eq(comebacks.status, "published"),
        query.past ? lt(comebacks.date, today) : gte(comebacks.date, today),
        query.groupId ? eq(comebacks.groupId, query.groupId) : undefined,
      ),
    )
    .orderBy(query.past ? desc(comebacks.date) : asc(comebacks.date), asc(comebacks.time))
    .limit(query.past ? 30 : 100);
  return { items: rows.map((r) => toComeback(r.comeback, r, query.locale)) };
}

/** The public group page — only after the editorial check (D-012). */
export async function groupPage(
  db: Database,
  mediaBaseUrl: string,
  id: string,
  locale: ContentLocale,
  now = new Date(),
): Promise<GroupPage | null> {
  const [group] = await db.select().from(groups).where(eq(groups.id, id));
  if (!group || group.editorialCheck) return null;
  return {
    id: group.id,
    name: group.name,
    aka: group.aka,
    generation: group.generation,
    agency: group.agency,
    debutDate: group.debutDate,
    fandom: group.fandom,
    colors: group.colors,
    lightstick: group.lightstick,
    members: group.members,
    description: group.description[locale],
    links: group.links,
    comebacks: (await listComebacks(db, { locale, past: false, groupId: id }, now)).items,
    articles: await articlesForGroup(db, mediaBaseUrl, id, locale, now),
  };
}

// ---------------------------------------------------------------------------------------------
// Followers and e-mails
// ---------------------------------------------------------------------------------------------

/** Members who follow the group and whose latest "Comebacks" choice is on (open accounts). */
async function followers(db: Db, groupId: string) {
  const latest = db
    .selectDistinctOn([consents.customerId], { customerId: consents.customerId, granted: consents.granted })
    .from(consents)
    .where(eq(consents.kind, "notify_comebacks"))
    .orderBy(consents.customerId, desc(consents.at))
    .as("latest");
  return db
    .select({ id: customers.id, email: customers.email, name: customers.name, locale: customers.locale })
    .from(customerLists)
    .innerJoin(customers, eq(customers.id, customerLists.customerId))
    .innerJoin(latest, eq(latest.customerId, customers.id))
    .where(
      and(
        eq(customerLists.kind, "follow"),
        eq(customerLists.itemId, groupId),
        eq(latest.granted, true),
        isNull(customers.deletedAt),
      ),
    );
}

async function followerCount(db: Db, groupId: string) {
  return (await followers(db, groupId)).length;
}

function whenText(row: { date: string; time: string | null }, locale: Locale) {
  const [y, m, d] = row.date.split("-");
  const day = `${d}.${m}.${y}`;
  return row.time ? t(locale, "email.comeback.when", { day, time: row.time }) : day;
}

/**
 * One e-mail per member and entry (D-087), never in quiet hours (22:00–08:00: it waits for 08:00).
 * `correction` > 0 sends the short "new date" message for that change instead.
 */
async function queueComebackEmails(
  tx: Tx,
  row: ComebackRow,
  groupName: string,
  groupPublic: boolean,
  webUrl: string,
  correction: number,
  now: Date,
) {
  const runAt = nextSendTime(now);
  for (const member of await followers(tx, row.groupId)) {
    const locale = member.locale;
    const site = `${webUrl.replace(/\/$/, "")}/${locale}`;
    const link = groupPublic ? `${site}/groups/${row.groupId}` : `${site}/calendar`;
    const values = {
      name: member.name,
      group: groupName,
      title: row.title[contentLocale(locale)],
      when: whenText(row, locale),
      kind: t(locale, `comeback.kind.${row.kind}`),
      source: row.sourceName,
      sourceUrl: row.sourceUrl,
      link,
    };
    const key = correction
      ? `comeback-fix:${row.id}:${correction}:${member.id}`
      : `comeback:${row.id}:${member.id}`;
    await enqueue(
      tx,
      "email",
      {
        to: member.email,
        subject: t(locale, correction ? "email.comebackFix.subject" : "email.comeback.subject", values),
        text: [
          t(locale, correction ? "email.comebackFix.body" : "email.comeback.body", values),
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
// Admin → Групи и Календар
// ---------------------------------------------------------------------------------------------

export async function groupsForStaff(db: Database): Promise<AdminGroupList> {
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      generation: groups.generation,
      editorialCheck: groups.editorialCheck,
      review: groups.review,
    })
    .from(groups)
    .orderBy(asc(groups.name));
  return { items: rows };
}

export async function groupForStaff(db: Database, id: string): Promise<AdminGroup> {
  const [g] = await db.select().from(groups).where(eq(groups.id, id));
  if (!g) throw new GroupError("not_found", "No such group");
  return {
    id: g.id,
    name: g.name,
    aka: g.aka,
    generation: g.generation,
    agency: g.agency,
    debutDate: g.debutDate,
    fandom: g.fandom,
    colors: g.colors,
    lightstick: g.lightstick,
    members: g.members,
    description: g.description,
    links: g.links,
    editorialCheck: g.editorialCheck,
    review: g.review,
    followers: await followerCount(db, g.id),
  };
}

/** Facts as text and official links; "checked" makes the group page public (D-012). */
export async function saveGroup(db: Database, id: string, input: GroupInput, now = new Date()) {
  const { checked, ...facts } = input;
  const [row] = await db
    .update(groups)
    .set({ ...facts, editorialCheck: !checked, updatedAt: now, ...(checked && { review: null }) })
    .where(eq(groups.id, id))
    .returning({ id: groups.id });
  if (!row) throw new GroupError("not_found", "No such group");
}

/** Sends the group back with a note; its page comes off the site until it is checked again (D-127). */
export async function returnGroup(db: Database, id: string, note: string, now = new Date()) {
  const [row] = await db
    .update(groups)
    .set({ review: { note, returnedAt: now.toISOString(), fixedAt: null }, editorialCheck: true })
    .where(eq(groups.id, id))
    .returning({ id: groups.id });
  if (!row) throw new GroupError("not_found", "No such group");
}

export async function groupFixed(db: Database, id: string, now = new Date()) {
  const { review } = await groupForStaff(db, id);
  if (!review) return;
  await db
    .update(groups)
    .set({ review: { ...review, fixedAt: now.toISOString() } })
    .where(eq(groups.id, id));
}

const draftOf = (input: ComebackInput) => ({
  groupId: input.groupId,
  kind: input.kind,
  title: input.title,
  date: input.date,
  time: input.time && input.time.trim() ? input.time.trim() : null,
  sourceName: input.sourceName,
  sourceUrl: input.sourceUrl,
});

async function toAdmin(db: Database, row: ComebackRow): Promise<AdminComeback> {
  const [group] = await db.select({ name: groups.name }).from(groups).where(eq(groups.id, row.groupId));
  return {
    id: row.id,
    groupId: row.groupId,
    groupName: group?.name ?? row.groupId,
    kind: row.kind,
    title: row.title,
    date: row.date,
    time: row.time,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    corrections: row.corrections,
    followers: await followerCount(db, row.groupId),
    problems: comebackProblems({ ...row, time: row.time }),
  };
}

export async function comebacksForStaff(db: Database): Promise<AdminComebackList> {
  const rows = await db.select().from(comebacks).orderBy(desc(comebacks.date)).limit(200);
  return { items: await Promise.all(rows.map((r) => toAdmin(db, r))) };
}

async function load(db: Db, id: string) {
  const [row] = await db.select().from(comebacks).where(eq(comebacks.id, id));
  if (!row) throw new GroupError("not_found", "No such comeback");
  return row;
}

async function groupExists(db: Database, groupId: string) {
  const [g] = await db.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId));
  return !!g;
}

export async function createComeback(db: Database, input: ComebackInput, staffId: string | null) {
  const draft = draftOf(input);
  if (!(await groupExists(db, draft.groupId)))
    throw new GroupError("has_problems", "Unknown group", [{ code: "missing_group" }]);
  const problems = comebackProblems(draft).filter((p) => p.code === "bad_date" || p.code === "bad_kind");
  if (problems.length) throw new GroupError("has_problems", "Check the entry", problems);
  const [row] = await db
    .insert(comebacks)
    .values({ ...draft, kind: draft.kind, updatedBy: staffId })
    .returning();
  if (!row) throw new Error("comeback not created");
  return toAdmin(db, row);
}

/**
 * Saves an entry. A published one must stay complete; if its date or time changes, followers get
 * one short correction (never a second announcement).
 */
export async function saveComeback(
  db: Database,
  id: string,
  input: ComebackInput,
  staffId: string | null,
  webUrl: string,
  now = new Date(),
) {
  const draft = draftOf(input);
  const row = await load(db, id);
  if (!(await groupExists(db, draft.groupId)))
    throw new GroupError("has_problems", "Unknown group", [{ code: "missing_group" }]);
  const problems = comebackProblems(draft);
  if (row.status === "published" && problems.length)
    throw new GroupError("has_problems", "A published entry must stay complete", problems);
  if (problems.some((p) => p.code === "bad_date"))
    throw new GroupError("has_problems", "Check the date", problems);
  await db.transaction(async (tx) => {
    const moved = row.status === "published" && comebackMoved(row, draft);
    const [updated] = await tx
      .update(comebacks)
      .set({
        ...draft,
        corrections: moved ? row.corrections + 1 : row.corrections,
        updatedBy: staffId,
        updatedAt: now,
      })
      .where(eq(comebacks.id, id))
      .returning();
    if (moved && updated) {
      const [group] = await tx.select().from(groups).where(eq(groups.id, updated.groupId));
      await queueComebackEmails(
        tx,
        updated,
        group?.name ?? "",
        !group?.editorialCheck,
        webUrl,
        updated.corrections,
        now,
      );
    }
  });
  return toAdmin(db, await load(db, id));
}

/** Publishes the entry and e-mails the group's followers once (at 08:00 if it is quiet hours). */
export async function publishComeback(
  db: Database,
  id: string,
  staffId: string | null,
  webUrl: string,
  now = new Date(),
) {
  const row = await load(db, id);
  const problems = comebackProblems(row);
  if (problems.length) throw new GroupError("has_problems", "The entry is not complete", problems);
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(comebacks)
      .set({ status: "published", publishedAt: row.publishedAt ?? now, updatedBy: staffId, updatedAt: now })
      .where(and(eq(comebacks.id, id), eq(comebacks.status, "draft")))
      .returning();
    // Published before (taken down and back up): the first announcement's keys stop repeats.
    if (updated) {
      const [group] = await tx.select().from(groups).where(eq(groups.id, updated.groupId));
      await queueComebackEmails(tx, updated, group?.name ?? "", !group?.editorialCheck, webUrl, 0, now);
    }
  });
  return toAdmin(db, await load(db, id));
}

/** Hides the entry (for example a cancelled comeback); no e-mail. */
export async function unpublishComeback(db: Database, id: string, staffId: string | null, now = new Date()) {
  await load(db, id);
  await db
    .update(comebacks)
    .set({ status: "draft", updatedBy: staffId, updatedAt: now })
    .where(eq(comebacks.id, id));
  return toAdmin(db, await load(db, id));
}
