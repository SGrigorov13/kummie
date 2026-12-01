import { z } from "zod";
import { Localized } from "./catalogue";

/** A poll for readers. Totals appear after the member's own vote and for everyone once it closes. */
export const PollView = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(
    z.object({ label: z.string(), votes: z.number().int().nullable(), percent: z.number().int().nullable() }),
  ),
  opensAt: z.string(),
  closesAt: z.string(),
  open: z.boolean(),
  /** null for guests (they can look, members vote, D-088). */
  voted: z.boolean().nullable(),
  totalVotes: z.number().int().nullable(),
});
export type PollView = z.infer<typeof PollView>;
export const PollList = z.object({ items: z.array(PollView) });
export type PollList = z.infer<typeof PollList>;
export const PollVoteInput = z.object({ option: z.number().int().min(0).max(5) });

export const QuizSummary = z.object({ id: z.string(), title: z.string(), intro: z.string() });
export const QuizList = z.object({ items: z.array(QuizSummary) });
export type QuizList = z.infer<typeof QuizList>;
/** A quiz in one language; it runs in the browser (`quizOutcome` in @kummie/core). */
export const QuizView = QuizSummary.extend({
  questions: z.array(
    z.object({
      text: z.string(),
      answers: z.array(z.object({ text: z.string(), outcome: z.number().int() })),
    }),
  ),
  outcomes: z.array(z.object({ title: z.string(), text: z.string(), link: z.string() })),
});
export type QuizView = z.infer<typeof QuizView>;

// ---------- Admin ----------

const Problem = z.object({ code: z.string(), detail: z.string().optional() });
const Text = (max: number) => z.object({ bg: z.string().trim().max(max), en: z.string().trim().max(max) });

export const PollInput = z.object({
  question: Text(300),
  options: z.array(Text(120)).max(6),
  opensAt: z.iso.datetime({ offset: true }),
  closesAt: z.iso.datetime({ offset: true }),
});
export type PollInput = z.infer<typeof PollInput>;

export const AdminPoll = z.object({
  id: z.string(),
  question: Localized,
  options: z.array(z.object({ label: Localized, votes: z.number().int() })),
  opensAt: z.string(),
  closesAt: z.string(),
  status: z.enum(["draft", "published"]),
  totalVotes: z.number().int(),
  problems: z.array(Problem),
});
export type AdminPoll = z.infer<typeof AdminPoll>;
export const AdminPollList = z.object({ items: z.array(AdminPoll) });
export type AdminPollList = z.infer<typeof AdminPollList>;

export const QuizInput = z.object({
  title: Text(200),
  intro: Text(600),
  questions: z
    .array(
      z.object({
        text: Text(300),
        answers: z.array(z.object({ text: Text(200), outcome: z.number().int().min(0).max(7) })).max(6),
      }),
    )
    .max(15),
  outcomes: z
    .array(z.object({ title: Text(120), text: Text(1000), link: z.string().trim().max(300) }))
    .max(8),
});
export type QuizInput = z.infer<typeof QuizInput>;

export const AdminQuiz = QuizInput.extend({
  id: z.string(),
  status: z.enum(["draft", "published"]),
  publishedAt: z.string().nullable(),
  problems: z.array(Problem),
});
export type AdminQuiz = z.infer<typeof AdminQuiz>;
export const AdminQuizList = z.object({ items: z.array(AdminQuiz) });
export type AdminQuizList = z.infer<typeof AdminQuizList>;
