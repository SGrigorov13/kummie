import { ApiRequestError, type AdminTombolaList, type TombolaInput } from "@kummie/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

/** A local "YYYY-MM-DDTHH:mm" value as an ISO moment with the browser's offset. */
const toIso = (local: string) => new Date(local).toISOString();
/** An ISO moment as a "YYYY-MM-DDTHH:mm" value in the browser's time zone. */
const toLocal = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type Form = {
  name: string;
  prizes: string;
  opensAt: string;
  closesAt: string;
  drawAt: string;
  rulesBg: string;
  rulesEn: string;
  rulesRo: string;
};
const EMPTY: Form = {
  name: "",
  prizes: "",
  opensAt: "",
  closesAt: "",
  drawAt: "",
  rulesBg: "",
  rulesEn: "",
  rulesRo: "",
};

/** "Албум на винил | Vinyl album | Album pe vinil" per line; English falls back to Bulgarian. */
function toInput(form: Form): TombolaInput {
  return {
    name: form.name.trim(),
    prizes: form.prizes
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [bg = "", en = "", ro = ""] = line.split("|").map((part) => part.trim());
        return { bg, en: en || bg, ...(ro ? { ro } : {}) };
      }),
    opensAt: toIso(form.opensAt),
    closesAt: toIso(form.closesAt),
    drawAt: toIso(form.drawAt),
    rules: {
      bg: form.rulesBg.trim(),
      en: form.rulesEn.trim() || form.rulesBg.trim(),
      ...(form.rulesRo.trim() ? { ro: form.rulesRo.trim() } : {}),
    },
  };
}

/** Admin → Томбола (D-080, D-084): tombolas, the recorded draw and the winners. */
export function Tombolas() {
  const { t, locale } = useAdmin();
  const [data, setData] = useState<AdminTombolaList | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api.tombolas().then(setData);
  }, []);

  if (!data) return <p>{t("admin.loading")}</p>;
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");
  const fail = (e: unknown) =>
    setMessage(
      t("admin.saveFailed", {
        message: e instanceof ApiRequestError ? (e.body?.message ?? e.message) : String(e),
      }),
    );
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      const input = toInput(form);
      setData(editing ? await api.updateTombola(editing, input) : await api.createTombola(input));
      setForm(EMPTY);
      setEditing(null);
      setMessage(t("admin.saved"));
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.tombola.lead")}</p>
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={save}>
        <h2>{editing ? t("admin.tombola.edit") : t("admin.tombola.new")}</h2>
        <div className="field">
          <label htmlFor="tombola-name">{t("admin.tombola.name")}</label>
          <input
            id="tombola-name"
            required
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="tombola-prizes">{t("admin.tombola.prizes")}</label>
          <textarea
            id="tombola-prizes"
            required
            rows={3}
            value={form.prizes}
            onChange={(e) => set({ prizes: e.target.value })}
          />
        </div>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="tombola-opens">{t("admin.tombola.opens")}</label>
            <input
              id="tombola-opens"
              type="datetime-local"
              required
              value={form.opensAt}
              onChange={(e) => set({ opensAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="tombola-closes">{t("admin.tombola.closes")}</label>
            <input
              id="tombola-closes"
              type="datetime-local"
              required
              value={form.closesAt}
              onChange={(e) => set({ closesAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="tombola-draw">{t("admin.tombola.draw")}</label>
            <input
              id="tombola-draw"
              type="datetime-local"
              required
              value={form.drawAt}
              onChange={(e) => set({ drawAt: e.target.value })}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="tombola-rules-bg">{t("admin.tombola.rulesBg")}</label>
          <textarea
            id="tombola-rules-bg"
            required
            rows={8}
            value={form.rulesBg}
            onChange={(e) => set({ rulesBg: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="tombola-rules-en">{t("admin.tombola.rulesEn")}</label>
          <textarea
            id="tombola-rules-en"
            rows={8}
            value={form.rulesEn}
            onChange={(e) => set({ rulesEn: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="tombola-rules-ro">{t("admin.tombola.rulesRo")}</label>
          <textarea
            id="tombola-rules-ro"
            rows={8}
            value={form.rulesRo}
            onChange={(e) => set({ rulesRo: e.target.value })}
          />
        </div>
        <div className="row">
          <button type="submit" className="btn">
            {editing ? t("admin.tombola.save") : t("admin.tombola.create")}
          </button>
        </div>
      </form>

      {data.items.length === 0 ? <p>{t("admin.tombola.empty")}</p> : null}
      {data.items.map((item) => (
        <article key={item.id} className="panel stack">
          <h2>
            {item.name} · {t(`admin.tombola.phase.${item.phase}`)}
          </h2>
          <p>
            {when(item.opensAt)} – {when(item.closesAt)} · {t("admin.tombola.draw")}: {when(item.drawAt)}
          </p>
          <ul className="checklist">
            {item.prizes.map((prize, i) => (
              <li key={i}>{[prize.bg, prize.en, prize.ro].filter(Boolean).join(" / ")}</li>
            ))}
          </ul>
          <p className="note">
            {t("admin.tombola.counts", { entries: item.entries, waiting: item.waitingForParent })} ·{" "}
            {t("tombola.rules", { version: item.rulesVersion })}
          </p>
          <div className="row">
            {!item.drawnAt && item.entries === 0 ? (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setEditing(item.id);
                  setForm({
                    name: item.name,
                    prizes: item.prizes.map((p) => [p.bg, p.en, p.ro].filter(Boolean).join(" | ")).join("\n"),
                    opensAt: toLocal(item.opensAt),
                    closesAt: toLocal(item.closesAt),
                    drawAt: toLocal(item.drawAt),
                    rulesBg: item.rules.bg,
                    rulesEn: item.rules.en,
                    rulesRo: item.rules.ro ?? "",
                  });
                  window.scrollTo({ top: 0 });
                }}
              >
                {t("admin.tombola.edit")}
              </button>
            ) : null}
            {!item.drawnAt && item.entries > 0 ? (
              <span className="note">{t("admin.tombola.locked")}</span>
            ) : null}
            {item.phase === "closed" ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (window.confirm(t("admin.tombola.drawConfirm")))
                    void api.drawTombola(item.id).then(setData, fail);
                }}
              >
                {t("admin.tombola.doDraw")}
              </button>
            ) : null}
          </div>
          {item.drawnAt ? (
            <>
              <p>{t("admin.tombola.drawn", { date: when(item.drawnAt), count: item.validEntries ?? 0 })}</p>
              <p className="note">
                {t("admin.tombola.seed", { seed: "" })}
                <code>{item.seed}</code>
              </p>
              <h3>{t("admin.tombola.winners")}</h3>
              <ul className="checklist">
                {item.winners.map((w) => (
                  <li key={w.id}>
                    {w.prize}: №{w.number} · {w.name} · {w.email}
                    {w.minor ? ` · ${t("admin.tombola.minor", { email: w.parentEmail ?? "—" })}` : ""}
                    {w.minor
                      ? ` · ${w.prizeConfirmedAt ? t("admin.tombola.prizeConfirmed") : t("admin.tombola.prizeWaiting")}`
                      : ""}
                    {w.forfeitedAt ? (
                      ` · ${t("admin.tombola.forfeited")}`
                    ) : (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => {
                            if (window.confirm(t("admin.tombola.forfeitConfirm")))
                              void api.forfeitTombolaWinner(item.id, w.id).then(setData, fail);
                          }}
                        >
                          {t("admin.tombola.forfeit")}
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </article>
      ))}
    </section>
  );
}
