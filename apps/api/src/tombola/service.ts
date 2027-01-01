import { randomBytes } from "node:crypto";
import type { AdminTombolaList, ParentView, TombolaInput, TombolaPage } from "@kummie/contracts";
import {
  businessDay,
  drawOrder,
  entryCounts,
  maskEmail,
  needsParent,
  PARENT_LINK_DAYS,
  PARENT_MAX_REQUESTS,
  PARENT_RESEND_MINUTES,
  publicWinnerName,
  sofiaDateTime,
  tombolaPhase,
  isLocale,
  localized,
  type Localized,
} from "@kummie/core";
import { t, type Locale } from "@kummie/i18n";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { randomToken, sha256 } from "../auth/crypto";
import type { Database } from "../db/client";
import { customers, tombolaEntries, tombolaParentConsents, tombolas, tombolaWinners } from "../db/schema";
import { enqueue } from "../jobs/outbox";
import type { Tx } from "../shop/basics";

export class TombolaError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "not_open"
      | "not_allowed"
      | "rules_changed"
      | "too_many"
      | "has_entries"
      | "already_drawn"
      | "not_closed",
    message: string,
  ) {
    super(message);
    this.name = "TombolaError";
  }
}

type Tombola = typeof tombolas.$inferSelect;
type Customer = typeof customers.$inferSelect;
type Entry = typeof tombolaEntries.$inferSelect;
type Consent = typeof tombolaParentConsents.$inferSelect;
type Db = Database | Tx;

/** A short fingerprint of exactly the rules text people accept (every language it is written in). */
export function rulesVersionOf(rules: Localized): string {
  const ro = rules.ro?.trim() ? `\n---\n${rules.ro}` : "";
  return sha256(`${rules.bg}\n---\n${rules.en}${ro}`).slice(0, 12);
}

const asLocale = (value: string): Locale => (isLocale(value) ? value : "bg");
const pick = (value: Localized, locale: string) => localized(value, asLocale(locale)).text || value.bg;
const langOf = (value: Localized, locale: string) => localized(value, asLocale(locale)).lang;
const day = (moment: Date) => sofiaDateTime(moment).date;
const web = (webUrl: string) => webUrl.replace(/\/$/, "");

type ConsentState = "none" | "pending" | "confirmed" | "withdrawn" | "expired";
function consentState(consent: Consent | null | undefined, now: Date): ConsentState {
  if (!consent) return "none";
  if (consent.withdrawnAt) return "withdrawn";
  if (consent.confirmedAt) return "confirmed";
  if (consent.expiresAt.getTime() <= now.getTime()) return "expired";
  return "pending";
}

/** The latest parent consent of each entry. */
async function latestConsents(db: Db, entryIds: readonly string[]) {
  if (entryIds.length === 0) return new Map<string, Consent>();
  const rows = await db
    .selectDistinctOn([tombolaParentConsents.entryId])
    .from(tombolaParentConsents)
    .where(inArray(tombolaParentConsents.entryId, [...entryIds]))
    .orderBy(tombolaParentConsents.entryId, desc(tombolaParentConsents.requestedAt));
  return new Map(rows.map((r) => [r.entryId, r]));
}

async function getTombola(db: Db, id: string) {
  const [row] = await db.select().from(tombolas).where(eq(tombolas.id, id));
  if (!row) throw new TombolaError("not_found", "No such tombola");
  return row;
}

async function activeEntries(db: Db, tombolaId: string) {
  return db
    .select({ entry: tombolaEntries, customer: customers })
    .from(tombolaEntries)
    .innerJoin(customers, eq(customers.id, tombolaEntries.customerId))
    .where(
      and(
        eq(tombolaEntries.tombolaId, tombolaId),
        isNull(tombolaEntries.withdrawnAt),
        isNull(customers.deletedAt),
      ),
    );
}

// ---------------------------------------------------------------------------------------------
// The public page and the member's entry
// ---------------------------------------------------------------------------------------------

/** The public tombola page: the next tombola not drawn yet, and the published results. */
export async function tombolaPage(
  db: Database,
  locale: string,
  customer: Customer | null,
  now = new Date(),
): Promise<TombolaPage> {
  const [current] = await db
    .select()
    .from(tombolas)
    .where(isNull(tombolas.drawnAt))
    .orderBy(asc(tombolas.opensAt))
    .limit(1);
  const drawn = await db
    .select()
    .from(tombolas)
    .where(isNotNull(tombolas.drawnAt))
    .orderBy(desc(tombolas.drawnAt))
    .limit(8);

  const results = [];
  for (const tombola of drawn) {
    const winners = await db
      .select({ winner: tombolaWinners, entry: tombolaEntries, customer: customers })
      .from(tombolaWinners)
      .innerJoin(tombolaEntries, eq(tombolaEntries.id, tombolaWinners.entryId))
      .innerJoin(customers, eq(customers.id, tombolaEntries.customerId))
      .where(and(eq(tombolaWinners.tombolaId, tombola.id), isNull(tombolaWinners.forfeitedAt)))
      .orderBy(asc(tombolaWinners.prizeIndex));
    results.push({
      id: tombola.id,
      name: tombola.name,
      drawnAt: (tombola.drawnAt ?? now).toISOString(),
      validEntries: tombola.validEntries ?? 0,
      seed: tombola.drawSeed ?? "",
      winners: winners.map((w) => ({
        prize: pick(tombola.prizes[w.winner.prizeIndex] ?? { bg: "", en: "" }, locale),
        number: w.entry.number,
        name: publicWinnerName(w.customer.name, w.winner.minor),
      })),
    });
  }

  if (!current) return { current: null, results };
  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tombolaEntries)
    .where(and(eq(tombolaEntries.tombolaId, current.id), isNull(tombolaEntries.withdrawnAt)));
  let me: NonNullable<TombolaPage["current"]>["me"] = null;
  if (customer) {
    const [entry] = await db
      .select()
      .from(tombolaEntries)
      .where(
        and(
          eq(tombolaEntries.tombolaId, current.id),
          eq(tombolaEntries.customerId, customer.id),
          isNull(tombolaEntries.withdrawnAt),
        ),
      );
    const consent = entry ? (await latestConsents(db, [entry.id])).get(entry.id) : undefined;
    const state = consentState(consent, now);
    me = {
      minor: needsParent(customer.birthDate, businessDay(now)),
      entry: entry
        ? {
            number: entry.number,
            rulesVersion: entry.rulesVersion,
            parent: state,
            parentEmail: consent ? maskEmail(consent.parentEmail) : null,
            counts: entryCounts({
              birthDate: customer.birthDate,
              drawDay: businessDay(current.drawAt),
              parentConfirmed: state === "confirmed",
            }),
          }
        : null,
    };
  }
  return {
    current: {
      id: current.id,
      name: current.name,
      prizes: current.prizes.map((p) => pick(p, locale)),
      opensAt: current.opensAt.toISOString(),
      closesAt: current.closesAt.toISOString(),
      drawAt: current.drawAt.toISOString(),
      phase: tombolaPhase(current, now),
      rules: pick(current.rules, locale),
      rulesLang: langOf(current.rules, locale),
      rulesVersion: current.rulesVersion,
      entries: count?.n ?? 0,
      me,
    },
    results,
  };
}

/** A member enters: free, no purchase, after accepting exactly this version of the rules. */
export async function enterTombola(
  db: Database,
  tombolaId: string,
  customer: Customer,
  rulesVersion: string,
  ip: string | null,
  now = new Date(),
) {
  const tombola = await getTombola(db, tombolaId);
  if (tombolaPhase(tombola, now) !== "open") throw new TombolaError("not_open", "Entries are closed");
  if (rulesVersion !== tombola.rulesVersion)
    throw new TombolaError("rules_changed", "The rules have changed — read them again");
  await db
    .insert(tombolaEntries)
    .values({ tombolaId, customerId: customer.id, rulesVersion, acceptedAt: now, ip })
    .onConflictDoUpdate({
      target: [tombolaEntries.tombolaId, tombolaEntries.customerId],
      set: { rulesVersion, acceptedAt: now, ip, withdrawnAt: null },
    });
}

/** The member takes the entry back (while entries are open). */
export async function withdrawEntry(db: Database, tombolaId: string, customer: Customer, now = new Date()) {
  const tombola = await getTombola(db, tombolaId);
  if (tombolaPhase(tombola, now) !== "open") throw new TombolaError("not_open", "Entries are closed");
  await db
    .update(tombolaEntries)
    .set({ withdrawnAt: now })
    .where(and(eq(tombolaEntries.tombolaId, tombolaId), eq(tombolaEntries.customerId, customer.id)));
}

/** Under 18: the member gives a parent's e-mail; the parent gets a link to confirm. */
export async function askParent(
  db: Database,
  tombolaId: string,
  customer: Customer,
  parentEmail: string,
  webUrl: string,
  now = new Date(),
) {
  const tombola = await getTombola(db, tombolaId);
  if (tombolaPhase(tombola, now) !== "open") throw new TombolaError("not_open", "Entries are closed");
  if (!needsParent(customer.birthDate, businessDay(now)))
    throw new TombolaError("not_allowed", "Only for members under 18");
  if (parentEmail.trim().toLowerCase() === customer.email.toLowerCase())
    throw new TombolaError("not_allowed", "The parent's e-mail must not be your own");
  const [entry] = await db
    .select()
    .from(tombolaEntries)
    .where(
      and(
        eq(tombolaEntries.tombolaId, tombolaId),
        eq(tombolaEntries.customerId, customer.id),
        isNull(tombolaEntries.withdrawnAt),
      ),
    );
  if (!entry) throw new TombolaError("not_allowed", "Enter the tombola first");
  const requests = await db
    .select()
    .from(tombolaParentConsents)
    .where(eq(tombolaParentConsents.entryId, entry.id))
    .orderBy(desc(tombolaParentConsents.requestedAt));
  const latest = requests[0];
  if (consentState(latest, now) === "confirmed")
    throw new TombolaError("not_allowed", "A parent has already confirmed");
  if (
    requests.length >= PARENT_MAX_REQUESTS ||
    (latest && now.getTime() - latest.requestedAt.getTime() < PARENT_RESEND_MINUTES * 60_000)
  )
    throw new TombolaError("too_many", "Too many e-mails to a parent — try again later");

  const token = randomToken();
  const locale = asLocale(customer.locale);
  await db.transaction(async (tx) => {
    const [consent] = await tx
      .insert(tombolaParentConsents)
      .values({
        entryId: entry.id,
        parentEmail: parentEmail.trim(),
        tokenHash: sha256(token),
        requestedAt: now,
        expiresAt: new Date(now.getTime() + PARENT_LINK_DAYS * 86_400_000),
      })
      .returning();
    if (!consent) throw new Error("consent not created");
    const link = `${web(webUrl)}/${locale}/tombola/parent#t=${token}`;
    const key = `tombola-parent:${consent.id}`;
    await enqueue(
      tx,
      "email",
      {
        to: consent.parentEmail,
        subject: t(locale, "email.tombolaParent.subject", { child: customer.name }),
        text: [
          t(locale, "email.tombolaParent.body", {
            child: customer.name,
            tombola: tombola.name,
            prizes: tombola.prizes.map((p) => pick(p, locale)).join(", "),
            draw: day(tombola.drawAt),
            link,
            days: PARENT_LINK_DAYS,
          }),
          "",
          t(locale, "email.signoff", { site: `${web(webUrl)}/${locale}` }),
        ].join("\n"),
        locale,
        category: "transactional",
        idempotencyKey: key,
        cta: { label: t(locale, "email.cta.tombolaParent"), url: link },
      },
      key,
    );
  });
}

// ---------------------------------------------------------------------------------------------
// The parent's link (no account; the token is the proof)
// ---------------------------------------------------------------------------------------------

async function byToken(db: Db, token: string) {
  const hash = sha256(token);
  const [consent] = await db
    .select({ consent: tombolaParentConsents, entry: tombolaEntries, customer: customers })
    .from(tombolaParentConsents)
    .innerJoin(tombolaEntries, eq(tombolaEntries.id, tombolaParentConsents.entryId))
    .innerJoin(customers, eq(customers.id, tombolaEntries.customerId))
    .where(eq(tombolaParentConsents.tokenHash, hash));
  if (consent) {
    const tombola = await getTombola(db, consent.entry.tombolaId);
    return { kind: "consent" as const, ...consent, tombola, winner: null };
  }
  const [won] = await db
    .select({ winner: tombolaWinners, entry: tombolaEntries, customer: customers })
    .from(tombolaWinners)
    .innerJoin(tombolaEntries, eq(tombolaEntries.id, tombolaWinners.entryId))
    .innerJoin(customers, eq(customers.id, tombolaEntries.customerId))
    .where(eq(tombolaWinners.prizeTokenHash, hash));
  if (!won) throw new TombolaError("not_found", "This link is not valid");
  const tombola = await getTombola(db, won.entry.tombolaId);
  const latest = (await latestConsents(db, [won.entry.id])).get(won.entry.id) ?? null;
  return { kind: "prize" as const, ...won, consent: latest, tombola };
}

export async function parentView(db: Database, token: string, now = new Date()): Promise<ParentView> {
  const found = await byToken(db, token);
  const locale = found.customer.locale;
  const state = consentState(found.consent, now);
  const consent =
    state === "none"
      ? "closed"
      : (state === "pending" || state === "expired") && found.tombola.drawnAt
        ? "closed"
        : state;
  return {
    child: found.customer.name,
    tombola: found.tombola.name,
    prizes: found.tombola.prizes.map((p) => pick(p, locale)),
    drawAt: found.tombola.drawAt.toISOString(),
    rules: pick(found.tombola.rules, locale),
    rulesLang: langOf(found.tombola.rules, locale),
    rulesVersion: found.tombola.rulesVersion,
    consent,
    prize:
      found.kind === "prize" && !found.winner.forfeitedAt
        ? {
            name: pick(found.tombola.prizes[found.winner.prizeIndex] ?? { bg: "", en: "" }, locale),
            confirmed: !!found.winner.prizeConfirmedAt,
          }
        : null,
  };
}

/** The parent's declaration: name, time, IP and the rules version are recorded. */
export async function parentConfirm(
  db: Database,
  token: string,
  name: string,
  ip: string | null,
  now = new Date(),
) {
  const found = await byToken(db, token);
  if (found.kind !== "consent" || consentState(found.consent, now) !== "pending" || found.tombola.drawnAt)
    throw new TombolaError("not_allowed", "This confirmation is not possible any more");
  await db
    .update(tombolaParentConsents)
    .set({ confirmedAt: now, parentName: name, ip, rulesVersion: found.tombola.rulesVersion })
    .where(eq(tombolaParentConsents.id, found.consent.id));
}

/** The parent can take the consent back at any time. */
export async function parentWithdraw(db: Database, token: string, now = new Date()) {
  const found = await byToken(db, token);
  if (found.kind !== "consent") throw new TombolaError("not_allowed", "Use the link from the first e-mail");
  if (found.consent.withdrawnAt) return;
  await db
    .update(tombolaParentConsents)
    .set({ withdrawnAt: now })
    .where(eq(tombolaParentConsents.id, found.consent.id));
}

/** A minor won: the parent confirms the prize is sent to them. */
export async function parentPrize(db: Database, token: string, ip: string | null, now = new Date()) {
  const found = await byToken(db, token);
  if (found.kind !== "prize" || found.winner.forfeitedAt)
    throw new TombolaError("not_allowed", "There is no prize to confirm");
  if (found.winner.prizeConfirmedAt) return;
  await db
    .update(tombolaWinners)
    .set({ prizeConfirmedAt: now, prizeConfirmIp: ip })
    .where(eq(tombolaWinners.id, found.winner.id));
}

// ---------------------------------------------------------------------------------------------
// Admin: tombolas, the draw and the winners
// ---------------------------------------------------------------------------------------------

export async function listTombolas(db: Database, now = new Date()): Promise<AdminTombolaList> {
  const rows = await db.select().from(tombolas).orderBy(desc(tombolas.opensAt)).limit(20);
  const items = [];
  for (const tombola of rows) {
    const entries = await activeEntries(db, tombola.id);
    const consents = await latestConsents(
      db,
      entries.map((e) => e.entry.id),
    );
    const today = businessDay(now);
    const waitingForParent = entries.filter(
      (e) =>
        needsParent(e.customer.birthDate, today) &&
        consentState(consents.get(e.entry.id), now) !== "confirmed",
    ).length;
    const winners = await db
      .select({ winner: tombolaWinners, entry: tombolaEntries, customer: customers })
      .from(tombolaWinners)
      .innerJoin(tombolaEntries, eq(tombolaEntries.id, tombolaWinners.entryId))
      .innerJoin(customers, eq(customers.id, tombolaEntries.customerId))
      .where(eq(tombolaWinners.tombolaId, tombola.id))
      .orderBy(asc(tombolaWinners.prizeIndex), asc(tombolaWinners.createdAt));
    const winnerConsents = await latestConsents(
      db,
      winners.map((w) => w.entry.id),
    );
    items.push({
      id: tombola.id,
      name: tombola.name,
      prizes: tombola.prizes,
      opensAt: tombola.opensAt.toISOString(),
      closesAt: tombola.closesAt.toISOString(),
      drawAt: tombola.drawAt.toISOString(),
      rules: tombola.rules,
      rulesVersion: tombola.rulesVersion,
      phase: tombolaPhase(tombola, now),
      entries: entries.length,
      waitingForParent,
      drawnAt: tombola.drawnAt?.toISOString() ?? null,
      seed: tombola.drawSeed,
      validEntries: tombola.validEntries,
      winners: winners.map((w) => ({
        id: w.winner.id,
        prize: tombola.prizes[w.winner.prizeIndex]?.bg ?? "",
        number: w.entry.number,
        name: w.customer.name,
        email: w.customer.email,
        minor: w.winner.minor,
        parentEmail: w.winner.minor ? (winnerConsents.get(w.entry.id)?.parentEmail ?? null) : null,
        prizeConfirmedAt: w.winner.prizeConfirmedAt?.toISOString() ?? null,
        forfeitedAt: w.winner.forfeitedAt?.toISOString() ?? null,
      })),
    });
  }
  return { items };
}

export async function createTombola(db: Database, input: TombolaInput) {
  const [row] = await db
    .insert(tombolas)
    .values({
      name: input.name,
      prizes: input.prizes,
      opensAt: new Date(input.opensAt),
      closesAt: new Date(input.closesAt),
      drawAt: new Date(input.drawAt),
      rules: input.rules,
      rulesVersion: rulesVersionOf(input.rules),
    })
    .returning();
  if (!row) throw new Error("tombola not created");
  return row;
}

/** Changes are possible only until the first member enters (the rules people accept stay fixed). */
export async function updateTombola(db: Database, id: string, input: TombolaInput) {
  const tombola = await getTombola(db, id);
  if (tombola.drawnAt) throw new TombolaError("already_drawn", "This tombola has been drawn");
  const [entry] = await db
    .select({ id: tombolaEntries.id })
    .from(tombolaEntries)
    .where(eq(tombolaEntries.tombolaId, id))
    .limit(1);
  if (entry) throw new TombolaError("has_entries", "Members have entered — the tombola cannot change");
  await db
    .update(tombolas)
    .set({
      name: input.name,
      prizes: input.prizes,
      opensAt: new Date(input.opensAt),
      closesAt: new Date(input.closesAt),
      drawAt: new Date(input.drawAt),
      rules: input.rules,
      rulesVersion: rulesVersionOf(input.rules),
      updatedAt: new Date(),
    })
    .where(eq(tombolas.id, id));
}

/** Records the winner of one prize and queues the e-mails (to a minor's parent with a new link). */
async function awardPrize(
  tx: Tx,
  tombola: Tombola,
  prizeIndex: number,
  row: { entry: Entry; customer: Customer },
  consent: Consent | undefined,
  drawDay: string,
  webUrl: string,
) {
  const minor = needsParent(row.customer.birthDate, drawDay);
  const token = minor ? randomToken() : null;
  const [winner] = await tx
    .insert(tombolaWinners)
    .values({
      tombolaId: tombola.id,
      prizeIndex,
      entryId: row.entry.id,
      minor,
      prizeTokenHash: token ? sha256(token) : null,
    })
    .returning();
  if (!winner) throw new Error("winner not recorded");
  const locale = asLocale(row.customer.locale);
  const site = `${web(webUrl)}/${locale}`;
  const prize = pick(tombola.prizes[prizeIndex] ?? { bg: "", en: "" }, locale);
  const values = { name: row.customer.name, tombola: tombola.name, prize, number: row.entry.number };
  const winKey = `tombola-win:${winner.id}`;
  await enqueue(
    tx,
    "email",
    {
      to: row.customer.email,
      subject: t(locale, "email.tombolaWin.subject", values),
      text: [
        t(locale, minor ? "email.tombolaWin.minor" : "email.tombolaWin.body", values),
        "",
        t(locale, "email.signoff", { site }),
      ].join("\n"),
      locale,
      category: "transactional",
      idempotencyKey: winKey,
    },
    winKey,
  );
  if (minor && token && consent) {
    const link = `${site}/tombola/parent#t=${token}`;
    const key = `tombola-prize:${winner.id}`;
    await enqueue(
      tx,
      "email",
      {
        to: consent.parentEmail,
        subject: t(locale, "email.tombolaPrize.subject", { child: row.customer.name }),
        text: [
          t(locale, "email.tombolaPrize.body", {
            child: row.customer.name,
            tombola: tombola.name,
            prize,
            link,
          }),
          "",
          t(locale, "email.signoff", { site }),
        ].join("\n"),
        locale,
        category: "transactional",
        idempotencyKey: key,
        cta: { label: t(locale, "email.cta.tombolaPrize"), url: link },
      },
      key,
    );
  }
}

/**
 * The draw: only valid entries (not withdrawn, open account, a parent's yes for minors on the draw
 * day); a random seed is recorded and every valid entry gets its place in the order. Places
 * 1..prizes win; the next ones are the reserves for a forfeited prize.
 */
export async function drawTombola(
  db: Database,
  id: string,
  staffId: string | null,
  webUrl: string,
  now = new Date(),
) {
  await db.transaction(async (tx) => {
    const [tombola] = await tx.select().from(tombolas).where(eq(tombolas.id, id)).for("update");
    if (!tombola) throw new TombolaError("not_found", "No such tombola");
    if (tombola.drawnAt) throw new TombolaError("already_drawn", "This tombola has been drawn");
    if (now.getTime() < tombola.closesAt.getTime())
      throw new TombolaError("not_closed", "Entries are still open");
    const drawDay = businessDay(now);
    const entries = await activeEntries(tx, id);
    const consents = await latestConsents(
      tx,
      entries.map((e) => e.entry.id),
    );
    const valid = entries.filter((e) =>
      entryCounts({
        birthDate: e.customer.birthDate,
        drawDay,
        parentConfirmed: consentState(consents.get(e.entry.id), now) === "confirmed",
      }),
    );
    const seed = randomBytes(32).toString("hex");
    const order = drawOrder(
      valid.map((e) => ({ number: e.entry.number, score: sha256(`${seed}:${e.entry.number}`) })),
    );
    if (order.length > 0) {
      const numbers = `{${order.join(",")}}`;
      await tx.execute(
        sql`update ${tombolaEntries} set draw_rank = v.rank
            from unnest(${numbers}::bigint[]) with ordinality as v(number, rank)
            where ${tombolaEntries.number} = v.number`,
      );
    }
    await tx
      .update(tombolas)
      .set({ drawnAt: now, drawSeed: seed, validEntries: order.length, drawnBy: staffId, updatedAt: now })
      .where(eq(tombolas.id, id));
    for (let i = 0; i < Math.min(tombola.prizes.length, order.length); i++) {
      const row = valid.find((e) => e.entry.number === order[i]);
      if (row) await awardPrize(tx, tombola, i, row, consents.get(row.entry.id), drawDay, webUrl);
    }
  });
}

/**
 * A prize not taken (no answer, the parent did not confirm …): it passes to the next valid place
 * in the recorded order who has not won yet.
 */
export async function forfeitWinner(
  db: Database,
  tombolaId: string,
  winnerId: string,
  webUrl: string,
  now = new Date(),
) {
  await db.transaction(async (tx) => {
    const [tombola] = await tx.select().from(tombolas).where(eq(tombolas.id, tombolaId)).for("update");
    if (!tombola?.drawnAt) throw new TombolaError("not_found", "No such drawn tombola");
    const [winner] = await tx
      .select()
      .from(tombolaWinners)
      .where(and(eq(tombolaWinners.id, winnerId), eq(tombolaWinners.tombolaId, tombolaId)));
    if (!winner) throw new TombolaError("not_found", "No such winner");
    if (winner.forfeitedAt) throw new TombolaError("not_allowed", "Already passed on");
    await tx.update(tombolaWinners).set({ forfeitedAt: now }).where(eq(tombolaWinners.id, winner.id));

    const drawDay = businessDay(tombola.drawnAt);
    const taken = await tx
      .select({ entryId: tombolaWinners.entryId })
      .from(tombolaWinners)
      .where(eq(tombolaWinners.tombolaId, tombolaId));
    const won = new Set(taken.map((r) => r.entryId));
    const candidates = (await activeEntries(tx, tombolaId))
      .filter((e) => e.entry.drawRank !== null && !won.has(e.entry.id))
      .toSorted((a, b) => (a.entry.drawRank ?? 0) - (b.entry.drawRank ?? 0));
    const consents = await latestConsents(
      tx,
      candidates.map((e) => e.entry.id),
    );
    const next = candidates.find((e) =>
      entryCounts({
        birthDate: e.customer.birthDate,
        drawDay,
        parentConfirmed: consentState(consents.get(e.entry.id), now) === "confirmed",
      }),
    );
    if (next)
      await awardPrize(tx, tombola, winner.prizeIndex, next, consents.get(next.entry.id), drawDay, webUrl);
  });
}
