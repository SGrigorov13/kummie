/**
 * Polls and quizzes in KUMMIE Magazine (M4 part 4, D-087, D-088). Only on Magazine pages and the
 * home page — never on Chingu Desk; readers never write text, so nothing needs moderation.
 * Polls: signed-in members vote once; only totals are kept (who voted is kept apart from what).
 * Quizzes run in the browser: nothing about the reader is stored. Pure functions.
 */

type Localized = { bg: string; en: string };

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 6;
export const QUIZ_MAX_QUESTIONS = 15;
export const QUIZ_MIN_ANSWERS = 2;
export const QUIZ_MAX_ANSWERS = 6;
export const QUIZ_MIN_OUTCOMES = 2;
export const QUIZ_MAX_OUTCOMES = 8;

const filled = (value: Localized) => value.bg.trim() !== "" && value.en.trim() !== "";
const SAFE_LINK = /^(\/[^\s<>"]*|https:\/\/[^\s<>"]+)$/;

export type InteractiveProblem = { code: string; detail?: string };

export function pollOpen(poll: { opensAt: Date; closesAt: Date }, now: Date): boolean {
  return now.getTime() >= poll.opensAt.getTime() && now.getTime() < poll.closesAt.getTime();
}

/** Results are shown to a member after voting and to everyone once the poll has closed. */
export function pollResultsVisible(poll: { closesAt: Date }, voted: boolean, now: Date): boolean {
  return voted || now.getTime() >= poll.closesAt.getTime();
}

/** Whole percentages that add up to 100 (largest remainder), or zeros without votes. */
export function pollPercentages(votes: readonly number[]): number[] {
  const total = votes.reduce((a, b) => a + b, 0);
  if (total === 0) return votes.map(() => 0);
  const exact = votes.map((v) => (v * 100) / total);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .toSorted((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] = (out[i] ?? 0) + 1;
    left -= 1;
  }
  return out;
}

export function pollProblems(poll: {
  question: Localized;
  options: readonly Localized[];
  opensAt: Date;
  closesAt: Date;
}): InteractiveProblem[] {
  const problems: InteractiveProblem[] = [];
  if (!filled(poll.question)) problems.push({ code: "question" });
  if (poll.options.length < POLL_MIN_OPTIONS || poll.options.length > POLL_MAX_OPTIONS)
    problems.push({ code: "option_count" });
  poll.options.forEach((option, i) => {
    if (!filled(option)) problems.push({ code: "option", detail: String(i + 1) });
  });
  if (poll.closesAt.getTime() <= poll.opensAt.getTime()) problems.push({ code: "dates" });
  return problems;
}

export type Quiz = {
  title: Localized;
  intro: Localized;
  questions: { text: Localized; answers: { text: Localized; outcome: number }[] }[];
  outcomes: { title: Localized; text: Localized; link: string }[];
};

/** What stops a quiz from being published: both languages everywhere, valid outcomes and links. */
export function quizProblems(quiz: Quiz): InteractiveProblem[] {
  const problems: InteractiveProblem[] = [];
  if (!filled(quiz.title)) problems.push({ code: "title" });
  if (!filled(quiz.intro)) problems.push({ code: "intro" });
  if (quiz.outcomes.length < QUIZ_MIN_OUTCOMES || quiz.outcomes.length > QUIZ_MAX_OUTCOMES)
    problems.push({ code: "outcome_count" });
  quiz.outcomes.forEach((o, i) => {
    if (!filled(o.title) || !filled(o.text)) problems.push({ code: "outcome", detail: String(i + 1) });
    if (o.link && !SAFE_LINK.test(o.link)) problems.push({ code: "outcome_link", detail: String(i + 1) });
  });
  if (quiz.questions.length < 1 || quiz.questions.length > QUIZ_MAX_QUESTIONS)
    problems.push({ code: "question_count" });
  quiz.questions.forEach((q, i) => {
    const n = String(i + 1);
    if (!filled(q.text)) problems.push({ code: "question", detail: n });
    if (q.answers.length < QUIZ_MIN_ANSWERS || q.answers.length > QUIZ_MAX_ANSWERS)
      problems.push({ code: "answer_count", detail: n });
    q.answers.forEach((a, j) => {
      if (!filled(a.text)) problems.push({ code: "answer", detail: `${n}.${j + 1}` });
      if (!Number.isInteger(a.outcome) || a.outcome < 0 || a.outcome >= quiz.outcomes.length)
        problems.push({ code: "answer_outcome", detail: `${n}.${j + 1}` });
    });
  });
  // Every outcome should be reachable, or a reader can never get it.
  quiz.outcomes.forEach((_, i) => {
    if (!quiz.questions.some((q) => q.answers.some((a) => a.outcome === i)))
      problems.push({ code: "outcome_unused", detail: String(i + 1) });
  });
  return problems;
}

/** The result: the outcome picked most often; a tie goes to the earlier outcome. */
export function quizOutcome(
  quiz: { questions: readonly { answers: readonly { outcome: number }[] }[]; outcomes: readonly unknown[] },
  picks: readonly number[],
): number {
  const counts = quiz.outcomes.map(() => 0);
  picks.forEach((answer, q) => {
    const outcome = quiz.questions[q]?.answers[answer]?.outcome;
    if (outcome !== undefined && outcome >= 0 && outcome < counts.length)
      counts[outcome] = (counts[outcome] ?? 0) + 1;
  });
  let best = 0;
  counts.forEach((c, i) => {
    if (c > (counts[best] ?? 0)) best = i;
  });
  return best;
}
