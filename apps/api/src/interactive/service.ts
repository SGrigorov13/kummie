import type {
  AdminPoll,
  AdminPollList,
  AdminQuiz,
  AdminQuizList,
  PollInput,
  PollList,
  PollView,
  QuizInput,
  QuizList,
  QuizView,
} from "@kummie/contracts";
import { pollOpen, pollPercentages, pollProblems, pollResultsVisible, quizProblems } from "@kummie/core";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { pollOptions, polls, pollVoters, quizzes } from "../db/schema";

export class InteractiveError extends Error {
  constructor(
    readonly code: "not_found" | "has_problems" | "closed" | "already_voted" | "has_votes" | "bad_option",
    message: string,
    readonly problems: { code: string; detail?: string }[] = [],
  ) {
    super(message);
    this.name = "InteractiveError";
  }
}

type Locale = "bg" | "en";
type PollRow = typeof polls.$inferSelect;
type QuizRow = typeof quizzes.$inferSelect;

/** Closed polls stay visible with their results this long. */
const RESULTS_DAYS = 60;

async function optionsOf(db: Database, pollIds: readonly string[]) {
  if (pollIds.length === 0) return [];
  return db
    .select()
    .from(pollOptions)
    .where(inArray(pollOptions.pollId, [...pollIds]))
    .orderBy(asc(pollOptions.position));
}

async function votedSet(db: Database, pollIds: readonly string[], customerId: string | null) {
  if (!customerId || pollIds.length === 0) return new Set<string>();
  const rows = await db
    .select({ pollId: pollVoters.pollId })
    .from(pollVoters)
    .where(and(inArray(pollVoters.pollId, [...pollIds]), eq(pollVoters.customerId, customerId)));
  return new Set(rows.map((r) => r.pollId));
}

function toView(
  poll: PollRow,
  options: (typeof pollOptions.$inferSelect)[],
  locale: Locale,
  voted: boolean | null,
  now: Date,
): PollView {
  const mine = options.filter((o) => o.pollId === poll.id);
  const show = pollResultsVisible(poll, voted === true, now);
  const percent = pollPercentages(mine.map((o) => o.votes));
  return {
    id: poll.id,
    question: poll.question[locale],
    options: mine.map((o, i) => ({
      label: o.label[locale],
      votes: show ? o.votes : null,
      percent: show ? (percent[i] ?? 0) : null,
    })),
    opensAt: poll.opensAt.toISOString(),
    closesAt: poll.closesAt.toISOString(),
    open: pollOpen(poll, now),
    voted,
    totalVotes: show ? mine.reduce((s, o) => s + o.votes, 0) : null,
  };
}

/** Published polls that have opened: the open ones, then those closed in the last 60 days. */
export async function listPolls(
  db: Database,
  locale: Locale,
  customerId: string | null,
  now = new Date(),
): Promise<PollList> {
  const since = new Date(now.getTime() - RESULTS_DAYS * 86_400_000);
  const rows = await db
    .select()
    .from(polls)
    .where(and(eq(polls.status, "published"), lte(polls.opensAt, now), gte(polls.closesAt, since)))
    .orderBy(desc(polls.closesAt))
    .limit(20);
  const options = await optionsOf(
    db,
    rows.map((r) => r.id),
  );
  const voted = await votedSet(
    db,
    rows.map((r) => r.id),
    customerId,
  );
  const items = rows.map((r) => toView(r, options, locale, customerId ? voted.has(r.id) : null, now));
  return { items: items.toSorted((a, b) => Number(b.open) - Number(a.open)) };
}

export async function getPoll(
  db: Database,
  id: string,
  locale: Locale,
  customerId: string | null,
  now = new Date(),
): Promise<PollView | null> {
  const [row] = await db.select().from(polls).where(eq(polls.id, id));
  if (!row || row.status !== "published" || row.opensAt.getTime() > now.getTime()) return null;
  const options = await optionsOf(db, [row.id]);
  const voted = await votedSet(db, [row.id], customerId);
  return toView(row, options, locale, customerId ? voted.has(row.id) : null, now);
}

/**
 * One vote per member (D-088). The voter row and the total are written together, but the voter row
 * does not say which answer: only totals exist.
 */
export async function vote(db: Database, id: string, customerId: string, option: number, now = new Date()) {
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(polls).where(eq(polls.id, id)).for("update");
    if (!row || row.status !== "published") throw new InteractiveError("not_found", "No such poll");
    if (!pollOpen(row, now)) throw new InteractiveError("closed", "The poll is not open");
    const [voter] = await tx
      .insert(pollVoters)
      .values({ pollId: id, customerId, at: now })
      .onConflictDoNothing()
      .returning();
    if (!voter) throw new InteractiveError("already_voted", "You have already voted");
    const [updated] = await tx
      .update(pollOptions)
      .set({ votes: sql`${pollOptions.votes} + 1` })
      .where(and(eq(pollOptions.pollId, id), eq(pollOptions.position, option)))
      .returning();
    if (!updated) throw new InteractiveError("bad_option", "No such answer");
  });
}

/** Existing polls among the ids (for the article check). */
export async function existingPollIds(db: Database, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await db
    .select({ id: polls.id })
    .from(polls)
    .where(inArray(polls.id, [...ids]));
  return new Set(rows.map((r) => r.id));
}

// ---------- Quizzes for readers ----------

export async function listQuizzes(db: Database, locale: Locale): Promise<QuizList> {
  const rows = await db
    .select()
    .from(quizzes)
    .where(eq(quizzes.status, "published"))
    .orderBy(desc(quizzes.publishedAt))
    .limit(50);
  return { items: rows.map((q) => ({ id: q.id, title: q.title[locale], intro: q.intro[locale] })) };
}

export async function getQuiz(db: Database, id: string, locale: Locale): Promise<QuizView | null> {
  const [q] = await db.select().from(quizzes).where(eq(quizzes.id, id));
  if (!q || q.status !== "published") return null;
  return {
    id: q.id,
    title: q.title[locale],
    intro: q.intro[locale],
    questions: q.questions.map((question) => ({
      text: question.text[locale],
      answers: question.answers.map((a) => ({ text: a.text[locale], outcome: a.outcome })),
    })),
    outcomes: q.outcomes.map((o) => ({ title: o.title[locale], text: o.text[locale], link: o.link })),
  };
}

// ---------- Admin ----------

async function adminPoll(db: Database, row: PollRow): Promise<AdminPoll> {
  const options = await optionsOf(db, [row.id]);
  const labels = options.map((o) => o.label);
  return {
    id: row.id,
    question: row.question,
    options: options.map((o) => ({ label: o.label, votes: o.votes })),
    opensAt: row.opensAt.toISOString(),
    closesAt: row.closesAt.toISOString(),
    status: row.status,
    totalVotes: options.reduce((s, o) => s + o.votes, 0),
    problems: pollProblems({
      question: row.question,
      options: labels,
      opensAt: row.opensAt,
      closesAt: row.closesAt,
    }),
  };
}

export async function pollsForStaff(db: Database): Promise<AdminPollList> {
  const rows = await db.select().from(polls).orderBy(desc(polls.opensAt)).limit(100);
  return { items: await Promise.all(rows.map((r) => adminPoll(db, r))) };
}

async function loadPoll(db: Database, id: string) {
  const [row] = await db.select().from(polls).where(eq(polls.id, id));
  if (!row) throw new InteractiveError("not_found", "No such poll");
  return row;
}

/** Saves a poll; the answers cannot change once someone has voted (the totals would mean nothing). */
export async function savePoll(db: Database, id: string | null, input: PollInput, staffId: string | null) {
  const fields = {
    question: input.question,
    opensAt: new Date(input.opensAt),
    closesAt: new Date(input.closesAt),
    updatedBy: staffId,
    updatedAt: new Date(),
  };
  if (fields.closesAt.getTime() <= fields.opensAt.getTime())
    throw new InteractiveError("has_problems", "Check the dates", [{ code: "dates" }]);
  return db.transaction(async (tx) => {
    let pollId = id;
    if (pollId) {
      const [votes] = await tx
        .select({ n: sql<number>`coalesce(sum(${pollOptions.votes}), 0)::int` })
        .from(pollOptions)
        .where(eq(pollOptions.pollId, pollId));
      const [current] = await tx.select().from(polls).where(eq(polls.id, pollId));
      if (!current) throw new InteractiveError("not_found", "No such poll");
      const currentOptions = await tx
        .select()
        .from(pollOptions)
        .where(eq(pollOptions.pollId, pollId))
        .orderBy(asc(pollOptions.position));
      const sameAnswers =
        currentOptions.length === input.options.length &&
        currentOptions.every((o, i) => JSON.stringify(o.label) === JSON.stringify(input.options[i]));
      if ((votes?.n ?? 0) > 0 && !sameAnswers)
        throw new InteractiveError("has_votes", "Members have voted — the answers cannot change");
      await tx.update(polls).set(fields).where(eq(polls.id, pollId));
      if (!sameAnswers) await tx.delete(pollOptions).where(eq(pollOptions.pollId, pollId));
      else return pollId;
    } else {
      const [created] = await tx.insert(polls).values(fields).returning({ id: polls.id });
      if (!created) throw new Error("poll not created");
      pollId = created.id;
    }
    if (input.options.length)
      await tx
        .insert(pollOptions)
        .values(input.options.map((label, position) => ({ pollId: pollId as string, position, label })));
    return pollId;
  });
}

export async function pollForStaff(db: Database, id: string) {
  return adminPoll(db, await loadPoll(db, id));
}

export async function setPollStatus(db: Database, id: string, publish: boolean, staffId: string | null) {
  const row = await loadPoll(db, id);
  if (publish) {
    const view = await adminPoll(db, row);
    if (view.problems.length)
      throw new InteractiveError("has_problems", "The poll is not complete", view.problems);
  }
  await db
    .update(polls)
    .set({ status: publish ? "published" : "draft", updatedBy: staffId, updatedAt: new Date() })
    .where(eq(polls.id, id));
}

function adminQuiz(row: QuizRow): AdminQuiz {
  const quiz = { title: row.title, intro: row.intro, questions: row.questions, outcomes: row.outcomes };
  return {
    id: row.id,
    ...quiz,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    problems: quizProblems(quiz),
  };
}

export async function quizzesForStaff(db: Database): Promise<AdminQuizList> {
  const rows = await db.select().from(quizzes).orderBy(desc(quizzes.updatedAt)).limit(100);
  return { items: rows.map(adminQuiz) };
}

async function loadQuiz(db: Database, id: string) {
  const [row] = await db.select().from(quizzes).where(eq(quizzes.id, id));
  if (!row) throw new InteractiveError("not_found", "No such quiz");
  return row;
}

/** Saves a quiz; a published one must stay complete. */
export async function saveQuiz(db: Database, id: string | null, input: QuizInput, staffId: string | null) {
  if (id) {
    const row = await loadQuiz(db, id);
    const problems = quizProblems(input);
    if (row.status === "published" && problems.length)
      throw new InteractiveError("has_problems", "A published quiz must stay complete", problems);
    await db
      .update(quizzes)
      .set({ ...input, updatedBy: staffId, updatedAt: new Date() })
      .where(eq(quizzes.id, id));
    return adminQuiz(await loadQuiz(db, id));
  }
  const [created] = await db
    .insert(quizzes)
    .values({ ...input, updatedBy: staffId })
    .returning();
  if (!created) throw new Error("quiz not created");
  return adminQuiz(created);
}

export async function setQuizStatus(db: Database, id: string, publish: boolean, staffId: string | null) {
  const row = await loadQuiz(db, id);
  if (publish) {
    const problems = quizProblems(row);
    if (problems.length) throw new InteractiveError("has_problems", "The quiz is not complete", problems);
  }
  await db
    .update(quizzes)
    .set({
      status: publish ? "published" : "draft",
      publishedAt: publish ? (row.publishedAt ?? new Date()) : row.publishedAt,
      updatedBy: staffId,
      updatedAt: new Date(),
    })
    .where(eq(quizzes.id, id));
  return adminQuiz(await loadQuiz(db, id));
}
