import {
  ApiRequestError,
  type AdminComeback,
  type AdminComebackList,
  type AdminGroupList,
  type ComebackInput,
} from "@kummie/contracts";
import { COMEBACK_KINDS } from "@kummie/core";
import type { MessageKey } from "@kummie/i18n";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

const EMPTY: ComebackInput = {
  groupId: "",
  kind: "album",
  title: { bg: "", en: "" },
  date: "",
  time: null,
  sourceName: "",
  sourceUrl: "",
};

const toInput = (c: AdminComeback): ComebackInput => ({
  groupId: c.groupId,
  kind: c.kind,
  title: c.title,
  date: c.date,
  time: c.time,
  sourceName: c.sourceName,
  sourceUrl: c.sourceUrl,
});

/**
 * Admin → Календар (M4 part 2, D-087): comeback entries with a required source; publishing
 * e-mails the group's followers once; a moved date sends one short correction.
 */
export function Calendar() {
  const { t, locale } = useAdmin();
  const [list, setList] = useState<AdminComebackList | null>(null);
  const [groups, setGroups] = useState<AdminGroupList | null>(null);
  const [form, setForm] = useState<ComebackInput>(EMPTY);
  const [editing, setEditing] = useState<AdminComeback | null>(null);
  const [message, setMessage] = useState("");

  const reload = () => api.comebacks().then(setList);
  useEffect(() => {
    api.comebacks().then(setList);
    api.groupsForStaff().then(setGroups);
  }, []);

  if (!list || !groups) return <p>{t("admin.loading")}</p>;
  const fail = (e: unknown) => {
    const body =
      e instanceof ApiRequestError
        ? (e.body as { message?: string; problems?: { code: string; locale?: string }[] } | null)
        : null;
    setMessage(
      body?.problems?.length
        ? body.problems.map((p) => problemText(p)).join("; ")
        : t("admin.saveFailed", { message: body?.message ?? String(e) }),
    );
  };
  const problemText = (p: { code: string; locale?: string }) =>
    `${p.locale ? `${p.locale.toUpperCase()}: ` : ""}${t(`admin.calendar.problem.${p.code}` as MessageKey)}`;
  const set = (patch: Partial<ComebackInput>) => setForm({ ...form, ...patch });
  const day = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    const input = { ...form, time: form.time?.trim() ? form.time.trim() : null };
    try {
      if (editing) {
        const moved =
          editing.status === "published" && (editing.date !== input.date || editing.time !== input.time);
        if (moved && !window.confirm(t("admin.calendar.moveConfirm"))) return;
        await api.saveComeback(editing.id, input);
      } else {
        await api.newComeback(input);
      }
      setForm(EMPTY);
      setEditing(null);
      setMessage(t("admin.saved"));
      await reload();
    } catch (e) {
      fail(e);
    }
  }

  async function publish(c: AdminComeback) {
    if (!window.confirm(t("admin.calendar.publishConfirm", { count: c.followers }))) return;
    try {
      await api.publishComeback(c.id);
      setMessage(t("admin.calendar.published"));
      await reload();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.calendar.lead")}</p>
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={save}>
        <h2>{editing ? t("admin.calendar.edit") : t("admin.calendar.new")}</h2>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="cb-group">{t("admin.calendar.group")}</label>
            <select
              id="cb-group"
              required
              value={form.groupId}
              onChange={(e) => set({ groupId: e.target.value })}
            >
              <option value="">—</option>
              {groups.items.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cb-kind">{t("admin.calendar.kind")}</label>
            <select
              id="cb-kind"
              value={form.kind}
              onChange={(e) => set({ kind: e.target.value as ComebackInput["kind"] })}
            >
              {COMEBACK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`comeback.kind.${k}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cb-date">{t("admin.calendar.date")}</label>
            <input
              id="cb-date"
              type="date"
              required
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cb-title-bg">{t("admin.calendar.titleBg")}</label>
            <input
              id="cb-title-bg"
              value={form.title.bg}
              onChange={(e) => set({ title: { ...form.title, bg: e.target.value } })}
            />
          </div>
          <div className="field">
            <label htmlFor="cb-title-en">{t("admin.calendar.titleEn")}</label>
            <input
              id="cb-title-en"
              value={form.title.en}
              onChange={(e) => set({ title: { ...form.title, en: e.target.value } })}
            />
          </div>
          <div className="field">
            <label htmlFor="cb-time">{t("admin.calendar.time")}</label>
            <input
              id="cb-time"
              type="time"
              value={form.time ?? ""}
              onChange={(e) => set({ time: e.target.value || null })}
            />
          </div>
          <div className="field">
            <label htmlFor="cb-source">{t("admin.calendar.sourceName")}</label>
            <input
              id="cb-source"
              value={form.sourceName}
              onChange={(e) => set({ sourceName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cb-url">{t("admin.calendar.sourceUrl")}</label>
            <input
              id="cb-url"
              type="url"
              value={form.sourceUrl}
              onChange={(e) => set({ sourceUrl: e.target.value })}
            />
          </div>
        </div>
        <div className="row">
          <button type="submit" className="btn">
            {editing ? t("admin.calendar.save") : t("admin.calendar.create")}
          </button>
          {editing ? (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY);
              }}
            >
              {t("admin.calendar.cancel")}
            </button>
          ) : null}
        </div>
      </form>

      {list.items.length === 0 ? <p>{t("admin.calendar.empty")}</p> : null}
      {list.items.map((c) => (
        <article key={c.id} className="panel stack">
          <h3>
            {day(c.date)}
            {c.time ? ` ${c.time}` : ""} · {c.groupName} · {t(`comeback.kind.${c.kind}`)}
          </h3>
          <p>
            {c.title[locale === "bg" ? "bg" : "en"]} ·{" "}
            <a href={c.sourceUrl} target="_blank" rel="noreferrer">
              {c.sourceName}
            </a>
          </p>
          <p className="note">
            {c.status === "published" ? t("admin.calendar.published") : t("admin.calendar.draft")}
            {c.corrections ? ` · ${t("admin.calendar.corrections", { count: c.corrections })}` : ""} ·{" "}
            {t("admin.groups.followers", { count: c.followers })}
          </p>
          {c.problems.length ? <p className="error">{c.problems.map(problemText).join("; ")}</p> : null}
          <div className="row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setEditing(c);
                setForm(toInput(c));
                window.scrollTo({ top: 0 });
              }}
            >
              {t("admin.calendar.edit")}
            </button>
            {c.status === "draft" ? (
              <button
                type="button"
                className="btn"
                disabled={c.problems.length > 0}
                onClick={() => void publish(c)}
              >
                {t("admin.calendar.publish")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => void api.unpublishComeback(c.id).then(reload, fail)}
              >
                {t("admin.calendar.unpublish")}
              </button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
