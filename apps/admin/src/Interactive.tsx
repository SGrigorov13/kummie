import {
  ApiRequestError,
  type AdminPoll,
  type AdminPollList,
  type AdminQuiz,
  type AdminQuizList,
  type QuizInput,
} from "@kummie/contracts";
import type { MessageKey } from "@kummie/i18n";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

type Problem = { code: string; detail?: string };
const L = () => ({ bg: "", en: "" });

/** A local "YYYY-MM-DDTHH:mm" value as an ISO moment with the browser's offset, and back. */
const toIso = (local: string) => new Date(local).toISOString();
const toLocal = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function useProblemText() {
  const { t } = useAdmin();
  return (p: Problem) => t(`admin.interactive.problem.${p.code}` as MessageKey, { detail: p.detail ?? "" });
}

function useFail(setMessage: (m: string) => void) {
  const { t } = useAdmin();
  const problemText = useProblemText();
  return (e: unknown) => {
    const body =
      e instanceof ApiRequestError
        ? (e.body as { error?: string; message?: string; problems?: Problem[] } | null)
        : null;
    if (body?.problems?.length) setMessage(body.problems.map(problemText).join("; "));
    else if (body?.error === "interactive_has_votes") setMessage(problemText({ code: "has_votes" }));
    else setMessage(t("admin.saveFailed", { message: body?.message ?? String(e) }));
  };
}

/** Admin → Анкети и куизове (M4 part 4, D-087, D-088): Magazine only, never Chingu Desk. */
export function Interactive() {
  const { t } = useAdmin();
  const [tab, setTab] = useState<"polls" | "quizzes">("polls");
  return (
    <section className="stack">
      <p className="note">{t("admin.interactive.lead")}</p>
      <div className="row">
        {(["polls", "quizzes"] as const).map((id) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "btn" : "btn btn--secondary"}
            onClick={() => setTab(id)}
          >
            {t(`admin.interactive.${id}`)}
          </button>
        ))}
      </div>
      {tab === "polls" ? <Polls /> : <Quizzes />}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

type PollForm = {
  questionBg: string;
  questionEn: string;
  options: string;
  opensAt: string;
  closesAt: string;
};
const EMPTY_POLL: PollForm = { questionBg: "", questionEn: "", options: "", opensAt: "", closesAt: "" };

function Polls() {
  const { t, locale } = useAdmin();
  const [list, setList] = useState<AdminPollList | null>(null);
  const [form, setForm] = useState<PollForm>(EMPTY_POLL);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const fail = useFail(setMessage);
  const problemText = useProblemText();

  useEffect(() => {
    api.polls().then(setList);
  }, []);
  if (!list) return <p>{t("admin.loading")}</p>;
  const reload = () => api.polls().then(setList);
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");
  const set = (patch: Partial<PollForm>) => setForm({ ...form, ...patch });

  async function save(event: FormEvent) {
    event.preventDefault();
    const input = {
      question: { bg: form.questionBg, en: form.questionEn },
      options: form.options
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [bg = "", en = ""] = line.split("|").map((p) => p.trim());
          return { bg, en };
        }),
      opensAt: toIso(form.opensAt),
      closesAt: toIso(form.closesAt),
    };
    try {
      if (editing) await api.savePoll(editing, input);
      else await api.newPoll(input);
      setForm(EMPTY_POLL);
      setEditing(null);
      setMessage(t("admin.saved"));
      await reload();
    } catch (e) {
      fail(e);
    }
  }

  const edit = (p: AdminPoll) => {
    setEditing(p.id);
    setForm({
      questionBg: p.question.bg,
      questionEn: p.question.en,
      options: p.options.map((o) => `${o.label.bg} | ${o.label.en}`).join("\n"),
      opensAt: toLocal(p.opensAt),
      closesAt: toLocal(p.closesAt),
    });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="stack">
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={save}>
        <h2>{editing ? t("admin.interactive.edit") : t("admin.polls.new")}</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="poll-q-bg">{t("admin.polls.questionBg")}</label>
            <input
              id="poll-q-bg"
              value={form.questionBg}
              onChange={(e) => set({ questionBg: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="poll-q-en">{t("admin.polls.questionEn")}</label>
            <input
              id="poll-q-en"
              value={form.questionEn}
              onChange={(e) => set({ questionEn: e.target.value })}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="poll-options">{t("admin.polls.options")}</label>
          <textarea
            id="poll-options"
            rows={5}
            value={form.options}
            onChange={(e) => set({ options: e.target.value })}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="poll-opens">{t("admin.polls.opens")}</label>
            <input
              id="poll-opens"
              type="datetime-local"
              required
              value={form.opensAt}
              onChange={(e) => set({ opensAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="poll-closes">{t("admin.polls.closes")}</label>
            <input
              id="poll-closes"
              type="datetime-local"
              required
              value={form.closesAt}
              onChange={(e) => set({ closesAt: e.target.value })}
            />
          </div>
        </div>
        <div className="row">
          <button type="submit" className="btn">
            {editing ? t("admin.interactive.save") : t("admin.interactive.create")}
          </button>
          {editing ? (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY_POLL);
              }}
            >
              {t("admin.interactive.cancel")}
            </button>
          ) : null}
        </div>
      </form>

      {list.items.length === 0 ? <p>{t("admin.interactive.empty")}</p> : null}
      {list.items.map((p) => (
        <article key={p.id} className="panel stack">
          <h3>{p.question.bg || p.question.en}</h3>
          <p className="note">
            {p.status === "published" ? t("admin.interactive.published") : t("admin.interactive.draft")} ·{" "}
            {when(p.opensAt)} – {when(p.closesAt)} · {t("admin.polls.votes", { count: p.totalVotes })}
          </p>
          <ul className="checklist">
            {p.options.map((o, i) => (
              <li key={i}>
                {o.label.bg} / {o.label.en} — {o.votes}
              </li>
            ))}
          </ul>
          <p className="note">
            {t("admin.polls.id", { id: "" })}
            <code>{`{{poll:${p.id}}}`}</code>
          </p>
          {p.problems.length ? (
            <p className="error">
              {t("admin.interactive.problems")} {p.problems.map(problemText).join("; ")}
            </p>
          ) : null}
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => edit(p)}>
              {t("admin.interactive.edit")}
            </button>
            {p.status === "draft" ? (
              <button
                type="button"
                className="btn"
                disabled={p.problems.length > 0}
                onClick={() => void api.publishPoll(p.id).then(reload, fail)}
              >
                {t("admin.interactive.publish")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => void api.unpublishPoll(p.id).then(reload, fail)}
              >
                {t("admin.interactive.unpublish")}
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

const EMPTY_QUIZ = (): QuizInput => ({
  title: L(),
  intro: L(),
  questions: [
    {
      text: L(),
      answers: [
        { text: L(), outcome: 0 },
        { text: L(), outcome: 1 },
      ],
    },
  ],
  outcomes: [
    { title: L(), text: L(), link: "" },
    { title: L(), text: L(), link: "" },
  ],
});

function Quizzes() {
  const { t } = useAdmin();
  const [list, setList] = useState<AdminQuizList | null>(null);
  const [form, setForm] = useState<QuizInput>(EMPTY_QUIZ);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const fail = useFail(setMessage);
  const problemText = useProblemText();

  useEffect(() => {
    api.quizzes().then(setList);
  }, []);
  if (!list) return <p>{t("admin.loading")}</p>;
  const reload = () => api.quizzes().then(setList);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      if (editing) await api.saveQuiz(editing, form);
      else await api.newQuiz(form);
      setForm(EMPTY_QUIZ());
      setEditing(null);
      setMessage(t("admin.saved"));
      await reload();
    } catch (e) {
      fail(e);
    }
  }

  const text = (
    id: string,
    label: MessageKey,
    value: string,
    onChange: (value: string) => void,
    rows = 0,
  ) => (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      {rows ? (
        <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
  const update = (patch: Partial<QuizInput>) => setForm({ ...form, ...patch });
  const setOutcome = (i: number, patch: Partial<QuizInput["outcomes"][number]>) =>
    update({ outcomes: form.outcomes.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const setQuestion = (i: number, patch: Partial<QuizInput["questions"][number]>) =>
    update({ questions: form.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });

  return (
    <div className="stack">
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={save}>
        <h2>{editing ? t("admin.interactive.edit") : t("admin.quizzes.new")}</h2>
        <div className="grid-2">
          {text("quiz-title-bg", "admin.quizzes.titleBg", form.title.bg, (v) =>
            update({ title: { ...form.title, bg: v } }),
          )}
          {text("quiz-title-en", "admin.quizzes.titleEn", form.title.en, (v) =>
            update({ title: { ...form.title, en: v } }),
          )}
          {text(
            "quiz-intro-bg",
            "admin.quizzes.introBg",
            form.intro.bg,
            (v) => update({ intro: { ...form.intro, bg: v } }),
            3,
          )}
          {text(
            "quiz-intro-en",
            "admin.quizzes.introEn",
            form.intro.en,
            (v) => update({ intro: { ...form.intro, en: v } }),
            3,
          )}
        </div>

        <h3>{t("admin.quizzes.outcomes")}</h3>
        {form.outcomes.map((o, i) => (
          <fieldset key={i} className="fieldset stack">
            <legend>{t("admin.quizzes.outcome", { n: i + 1 })}</legend>
            <div className="grid-2">
              {text(`o${i}-t-bg`, "admin.quizzes.outcomeTitleBg", o.title.bg, (v) =>
                setOutcome(i, { title: { ...o.title, bg: v } }),
              )}
              {text(`o${i}-t-en`, "admin.quizzes.outcomeTitleEn", o.title.en, (v) =>
                setOutcome(i, { title: { ...o.title, en: v } }),
              )}
              {text(
                `o${i}-x-bg`,
                "admin.quizzes.outcomeTextBg",
                o.text.bg,
                (v) => setOutcome(i, { text: { ...o.text, bg: v } }),
                3,
              )}
              {text(
                `o${i}-x-en`,
                "admin.quizzes.outcomeTextEn",
                o.text.en,
                (v) => setOutcome(i, { text: { ...o.text, en: v } }),
                3,
              )}
            </div>
            {text(`o${i}-link`, "admin.quizzes.outcomeLink", o.link, (v) => setOutcome(i, { link: v }))}
            {form.outcomes.length > 2 ? (
              <button
                type="button"
                className="link-button"
                onClick={() =>
                  update({
                    outcomes: form.outcomes.filter((_, j) => j !== i),
                    // Answers that led to a removed result lose it; later results move up by one.
                    questions: form.questions.map((q) => ({
                      ...q,
                      answers: q.answers.map((a) => ({
                        ...a,
                        outcome: a.outcome > i ? a.outcome - 1 : a.outcome === i ? 0 : a.outcome,
                      })),
                    })),
                  })
                }
              >
                {t("admin.quizzes.remove")}
              </button>
            ) : null}
          </fieldset>
        ))}
        {form.outcomes.length < 8 ? (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => update({ outcomes: [...form.outcomes, { title: L(), text: L(), link: "" }] })}
          >
            {t("admin.quizzes.addOutcome")}
          </button>
        ) : null}

        <h3>{t("admin.quizzes.questions")}</h3>
        {form.questions.map((q, i) => (
          <fieldset key={i} className="fieldset stack">
            <legend>{t("admin.quizzes.question", { n: i + 1 })}</legend>
            <div className="grid-2">
              {text(`q${i}-bg`, "admin.quizzes.questionBg", q.text.bg, (v) =>
                setQuestion(i, { text: { ...q.text, bg: v } }),
              )}
              {text(`q${i}-en`, "admin.quizzes.questionEn", q.text.en, (v) =>
                setQuestion(i, { text: { ...q.text, en: v } }),
              )}
            </div>
            {q.answers.map((a, j) => {
              const setAnswer = (patch: Partial<(typeof q.answers)[number]>) =>
                setQuestion(i, { answers: q.answers.map((x, k) => (k === j ? { ...x, ...patch } : x)) });
              return (
                <div key={j} className="grid-3">
                  {text(`q${i}a${j}-bg`, "admin.quizzes.answerBg", a.text.bg, (v) =>
                    setAnswer({ text: { ...a.text, bg: v } }),
                  )}
                  {text(`q${i}a${j}-en`, "admin.quizzes.answerEn", a.text.en, (v) =>
                    setAnswer({ text: { ...a.text, en: v } }),
                  )}
                  <div className="field">
                    <label htmlFor={`q${i}a${j}-o`}>{t("admin.quizzes.leadsTo")}</label>
                    <select
                      id={`q${i}a${j}-o`}
                      value={a.outcome}
                      onChange={(e) => setAnswer({ outcome: Number(e.target.value) })}
                    >
                      {form.outcomes.map((o, k) => (
                        <option key={k} value={k}>
                          {k + 1}. {o.title.bg || o.title.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
            <div className="row">
              {q.answers.length < 6 ? (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setQuestion(i, { answers: [...q.answers, { text: L(), outcome: 0 }] })}
                >
                  {t("admin.quizzes.addAnswer")}
                </button>
              ) : null}
              {form.questions.length > 1 ? (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => update({ questions: form.questions.filter((_, k) => k !== i) })}
                >
                  {t("admin.quizzes.remove")}
                </button>
              ) : null}
            </div>
          </fieldset>
        ))}
        {form.questions.length < 15 ? (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() =>
              update({
                questions: [
                  ...form.questions,
                  {
                    text: L(),
                    answers: [
                      { text: L(), outcome: 0 },
                      { text: L(), outcome: 1 },
                    ],
                  },
                ],
              })
            }
          >
            {t("admin.quizzes.addQuestion")}
          </button>
        ) : null}
        <div className="row">
          <button type="submit" className="btn">
            {editing ? t("admin.interactive.save") : t("admin.interactive.create")}
          </button>
          {editing ? (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY_QUIZ());
              }}
            >
              {t("admin.interactive.cancel")}
            </button>
          ) : null}
        </div>
      </form>

      {list.items.length === 0 ? <p>{t("admin.interactive.empty")}</p> : null}
      {list.items.map((q: AdminQuiz) => (
        <article key={q.id} className="panel stack">
          <h3>{q.title.bg || q.title.en}</h3>
          <p className="note">
            {q.status === "published" ? t("admin.interactive.published") : t("admin.interactive.draft")} ·{" "}
            {q.questions.length} / {q.outcomes.length}
          </p>
          {q.problems.length ? (
            <p className="error">
              {t("admin.interactive.problems")} {q.problems.map(problemText).join("; ")}
            </p>
          ) : null}
          <div className="row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setEditing(q.id);
                setForm({ title: q.title, intro: q.intro, questions: q.questions, outcomes: q.outcomes });
                window.scrollTo({ top: 0 });
              }}
            >
              {t("admin.interactive.edit")}
            </button>
            {q.status === "draft" ? (
              <button
                type="button"
                className="btn"
                disabled={q.problems.length > 0}
                onClick={() => void api.publishQuiz(q.id).then(reload, fail)}
              >
                {t("admin.interactive.publish")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => void api.unpublishQuiz(q.id).then(reload, fail)}
              >
                {t("admin.interactive.unpublish")}
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
