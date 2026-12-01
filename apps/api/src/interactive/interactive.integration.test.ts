import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type {
  AdminPoll,
  AdminQuiz,
  LoginResponse,
  PollList,
  PollView,
  QuizList,
  QuizView,
} from "@kummie/contracts";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "../adapters/disk-storage";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { accountJobHandlers } from "../accounts/erasure";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { polls, pollVoters } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const HOUR = 3_600_000;
const L = (bg: string, en: string) => ({ bg, en });

describe.skipIf(!safe)("Magazine polls and quizzes (M4 part 4) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const storage = new MemoryStorage("http://api.test/media");
  const outbox: EmailMessage[] = [];
  const email: EmailAdapter = {
    name: "memory",
    send: async (m) => {
      outbox.push(m);
      return { messageId: String(outbox.length), accepted: true };
    },
  };
  let staffCookie = "";
  let ip = 0;

  const staff = (method: "GET" | "POST" | "PUT", path: string, payload?: unknown) =>
    app.inject({
      method,
      url: path,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: ADMIN, cookie: staffCookie },
    });
  const reader = (method: "GET" | "POST", path: string, payload?: unknown, cookie?: string) =>
    app.inject({
      method,
      url: path,
      remoteAddress: `10.15.0.${++ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: WEB, ...(cookie ? { cookie } : {}) },
    });
  async function member(address: string) {
    await reader("POST", "/auth/signup", {
      email: address,
      password: PASSWORD,
      name: address.split("@")[0],
      birthDate: "2008-03-03",
      locale: "bg",
      acceptTerms: true,
    });
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    const token = /#t=([A-Za-z0-9_-]+)/.exec(outbox.find((m) => m.to === address)?.text ?? "")?.[1] ?? "";
    const verified = await reader("POST", "/auth/verify", { token });
    return `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
  }

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    const accounts = { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false };
    app = buildApp({
      logger: false,
      checkDb: async () => "ok",
      accounts,
      media: storage,
      admin: {
        db: handle.db,
        secretBox: createSecretBox(randomBytes(32).toString("base64")),
        allowedOrigins: [ADMIN],
        cookieSecure: false,
        storage,
      },
    });
    await createStaff(handle.db, {
      email: "ed@kummie.test",
      name: "Ed",
      role: "content",
      password: PASSWORD,
    });
    const login = (
      await app.inject({
        method: "POST",
        url: "/admin-api/auth/login",
        payload: { email: "ed@kummie.test", password: PASSWORD },
        headers: { origin: ADMIN },
      })
    ).json() as LoginResponse;
    if (login.step !== "enroll") throw new Error("expected enrolment");
    const enrolled = await app.inject({
      method: "POST",
      url: "/admin-api/auth/enroll",
      payload: { challenge: login.challenge, code: totpCode(login.secret, timeStep()) },
      headers: { origin: ADMIN },
    });
    staffCookie = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("lets members vote once; totals only, shown after the vote and to everyone when it closes", async () => {
    const window = {
      opensAt: new Date(Date.now() - HOUR).toISOString(),
      closesAt: new Date(Date.now() + 24 * HOUR).toISOString(),
    };
    let poll = (
      await staff("POST", "/admin-api/polls", {
        question: L("Кой албум чакаш?", ""),
        options: [L("Първи", "First")],
        ...window,
      })
    ).json() as AdminPoll;
    expect(poll.problems.map((p) => p.code)).toEqual(["question", "option_count"]);
    expect((await staff("POST", `/admin-api/polls/${poll.id}/publish`, {})).statusCode).toBe(409);
    poll = (
      await staff("PUT", `/admin-api/polls/${poll.id}`, {
        question: L("Кой албум чакаш?", "Which album are you waiting for?"),
        options: [L("Първи", "First"), L("Втори", "Second"), L("Трети", "Third")],
        ...window,
      })
    ).json() as AdminPoll;
    await staff("POST", `/admin-api/polls/${poll.id}/publish`, {});

    // A guest sees the question, not the totals, and cannot vote.
    let view = (await reader("GET", `/polls/${poll.id}?locale=en`)).json() as PollView;
    expect(view).toMatchObject({
      question: "Which album are you waiting for?",
      open: true,
      voted: null,
      totalVotes: null,
    });
    expect(view.options.map((o) => o.votes)).toEqual([null, null, null]);
    expect((await reader("POST", `/polls/${poll.id}/vote`, { option: 0 })).statusCode).toBe(401);

    // Members (a 18-year-old here; minors may vote too) vote once and then see the totals.
    const ani = await member("ani@kummie.test");
    const bobi = await member("bobi@kummie.test");
    view = (await reader("GET", `/polls?locale=bg`, undefined, ani)).json().items[0] as PollView;
    expect(view.voted).toBe(false);
    view = (await reader("POST", `/polls/${poll.id}/vote?locale=bg`, { option: 1 }, ani)).json() as PollView;
    expect(view).toMatchObject({ voted: true, totalVotes: 1 });
    expect(view.options.map((o) => o.percent)).toEqual([0, 100, 0]);
    expect((await reader("POST", `/polls/${poll.id}/vote`, { option: 0 }, ani)).json().error).toBe(
      "poll_already_voted",
    );
    await reader("POST", `/polls/${poll.id}/vote`, { option: 2 }, bobi);
    // Bobi has not seen anything before voting; the guest still sees no totals while it is open.
    expect(((await reader("GET", `/polls/${poll.id}`)).json() as PollView).totalVotes).toBeNull();

    // Who voted is kept apart from what: the voter rows carry no answer.
    const voters = await handle.db.select().from(pollVoters).where(eq(pollVoters.pollId, poll.id));
    expect(voters).toHaveLength(2);
    expect(Object.keys(voters[0] ?? {}).toSorted()).toEqual(["at", "customerId", "pollId"]);

    // With votes, the answers cannot change.
    expect(
      (
        await staff("PUT", `/admin-api/polls/${poll.id}`, {
          question: L("Кой албум чакаш?", "Which album are you waiting for?"),
          options: [L("Друг", "Other"), L("Втори", "Second")],
          ...window,
        })
      ).json().error,
    ).toBe("interactive_has_votes");

    // Closed: everyone sees the result; voting is over.
    await handle.db
      .update(polls)
      .set({ closesAt: new Date(Date.now() - 1000) })
      .where(eq(polls.id, poll.id));
    view = (await reader("GET", `/polls/${poll.id}?locale=en`)).json() as PollView;
    expect(view).toMatchObject({ open: false, totalVotes: 2 });
    expect(view.options.map((o) => o.votes)).toEqual([0, 1, 1]);
    expect((await reader("POST", `/polls/${poll.id}/vote`, { option: 0 }, bobi)).json().error).toBe(
      "poll_closed",
    );
    expect(((await reader("GET", "/polls?locale=en")).json() as PollList).items).toHaveLength(1);
  });

  it("publishes only complete quizzes and serves them in one language, storing nothing about readers", async () => {
    const outcomes = [
      { title: L("Спокойни", "Calm"), text: L("Опитай балади.", "Try ballads."), link: "/bg/groups" },
      { title: L("Енергични", "Energetic"), text: L("Опитай денс.", "Try dance."), link: "" },
    ];
    let quiz = (
      await staff("POST", "/admin-api/quizzes", {
        title: L("Коя група да слушаш?", ""),
        intro: L("Два въпроса.", "Two questions."),
        questions: [
          {
            text: L("Ден?", "Day?"),
            answers: [
              { text: L("Спокоен", "Calm"), outcome: 0 },
              { text: L("Бърз", "Fast"), outcome: 0 },
            ],
          },
        ],
        outcomes,
      })
    ).json() as AdminQuiz;
    expect(quiz.problems.map((p) => p.code)).toEqual(["title", "outcome_unused"]);
    expect((await staff("POST", `/admin-api/quizzes/${quiz.id}/publish`, {})).statusCode).toBe(409);
    quiz = (
      await staff("PUT", `/admin-api/quizzes/${quiz.id}`, {
        title: L("Коя група да слушаш?", "Which group should you listen to?"),
        intro: L("Два въпроса.", "Two questions."),
        questions: [
          {
            text: L("Ден?", "Day?"),
            answers: [
              { text: L("Спокоен", "Calm"), outcome: 0 },
              { text: L("Бърз", "Fast"), outcome: 1 },
            ],
          },
        ],
        outcomes,
      })
    ).json() as AdminQuiz;
    expect(quiz.problems).toEqual([]);
    expect((await reader("GET", `/quizzes/${quiz.id}?locale=en`)).statusCode).toBe(404);
    await staff("POST", `/admin-api/quizzes/${quiz.id}/publish`, {});
    expect(((await reader("GET", "/quizzes?locale=en")).json() as QuizList).items[0]?.title).toBe(
      "Which group should you listen to?",
    );
    const view = (await reader("GET", `/quizzes/${quiz.id}?locale=bg`)).json() as QuizView;
    expect(view.questions[0]?.answers.map((a) => a.text)).toEqual(["Спокоен", "Бърз"]);
    expect(view.outcomes[0]).toEqual({ title: "Спокойни", text: "Опитай балади.", link: "/bg/groups" });
  });

  it("checks a poll placed in an article", async () => {
    const article = (await staff("POST", "/admin-api/articles", { section: "magazine" })).json() as {
      id: string;
    };
    const missing = "0b5e8a4c-1f2d-4c3b-9a8e-7d6c5b4a3f21";
    const saved = (
      await staff("PUT", `/admin-api/articles/${article.id}`, {
        title: L("Анкета", "Poll"),
        lead: L("Увод", "Lead"),
        body: L(`{{poll:${missing}}}`, "Text"),
        slug: L("anketa", "poll"),
        coverImageId: null,
        coverAlt: L("", ""),
      })
    ).json() as { problems: { code: string; detail?: string }[] };
    expect(saved.problems).toEqual([{ code: "unknown_poll", detail: missing }]);
  });
});
