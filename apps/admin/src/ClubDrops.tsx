import { ApiRequestError, type AdminClubDropList } from "@kummie/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

/** A local "YYYY-MM-DDTHH:mm" value as an ISO moment with the browser's offset. */
const toIso = (local: string) => new Date(local).toISOString();

/** Admin → Club Drop (D-080, D-081): events, their limited items, the link and the e-mail. */
export function ClubDrops() {
  const { t, locale } = useAdmin();
  const [data, setData] = useState<AdminClubDropList | null>(null);
  const [form, setForm] = useState({ name: "", startsAt: "", endsAt: "" });
  const [items, setItems] = useState<Record<string, { sku: string; kummies: string; limit: string }>>({});
  const [message, setMessage] = useState("");

  useEffect(() => {
    api.clubDrops().then(setData);
  }, []);

  if (!data) return <p>{t("admin.loading")}</p>;
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");
  const fail = (e: unknown) =>
    setMessage(
      t("admin.saveFailed", {
        message: e instanceof ApiRequestError ? (e.body?.message ?? e.message) : String(e),
      }),
    );

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      setData(
        await api.createClubDrop({
          name: form.name,
          startsAt: toIso(form.startsAt),
          endsAt: toIso(form.endsAt),
        }),
      );
      setForm({ name: "", startsAt: "", endsAt: "" });
      setMessage(t("admin.saved"));
    } catch (e) {
      fail(e);
    }
  }

  async function saveItem(dropId: string) {
    const draft = items[dropId];
    if (!draft) return;
    try {
      setData(
        await api.setClubDropItem(dropId, {
          sku: draft.sku.trim(),
          kummiesPrice: Number(draft.kummies),
          unitLimit: Number(draft.limit),
        }),
      );
      setItems({ ...items, [dropId]: { sku: "", kummies: "", limit: "" } });
      setMessage(t("admin.saved"));
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.clubDrops.lead")}</p>
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={create}>
        <h2>{t("admin.clubDrops.new")}</h2>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="drop-name">{t("admin.clubDrops.name")}</label>
            <input
              id="drop-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="drop-start">{t("admin.clubDrops.starts")}</label>
            <input
              id="drop-start"
              type="datetime-local"
              required
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="drop-end">{t("admin.clubDrops.ends")}</label>
            <input
              id="drop-end"
              type="datetime-local"
              required
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </div>
        </div>
        <div className="row">
          <button type="submit" className="btn">
            {t("admin.clubDrops.create")}
          </button>
        </div>
      </form>

      {data.items.length === 0 ? <p>{t("admin.clubDrops.empty")}</p> : null}
      {data.items.map((d) => {
        const draft = items[d.id] ?? { sku: "", kummies: "", limit: "" };
        const set = (patch: Partial<typeof draft>) => setItems({ ...items, [d.id]: { ...draft, ...patch } });
        return (
          <article key={d.id} className="panel stack">
            <h2>
              {d.name} {d.open ? `· ${t("admin.clubDrops.open")}` : ""}
            </h2>
            <p>
              {when(d.startsAt)} – {when(d.endsAt)}
            </p>
            <p className="note">
              {t("admin.clubDrops.link")}: <code>{d.link}</code>
            </p>
            <h3>{t("admin.clubDrops.items")}</h3>
            <ul className="checklist">
              {d.items.map((i) => (
                <li key={i.sku}>
                  {i.title} ({i.version}) · {i.sku} · {t("exchange.price", { kummies: i.kummiesPrice })} ·{" "}
                  {t("admin.clubDrops.sold", { sold: i.sold, remaining: i.remaining })}{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => api.removeClubDropItem(d.id, i.sku).then(setData, fail)}
                  >
                    {t("admin.clubDrops.remove")}
                  </button>
                </li>
              ))}
            </ul>
            <div className="grid-3">
              <div className="field">
                <label htmlFor={`sku-${d.id}`}>{t("admin.clubDrops.sku")}</label>
                <input id={`sku-${d.id}`} value={draft.sku} onChange={(e) => set({ sku: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`kummies-${d.id}`}>{t("admin.clubDrops.kummies")}</label>
                <input
                  id={`kummies-${d.id}`}
                  inputMode="numeric"
                  value={draft.kummies}
                  onChange={(e) => set({ kummies: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor={`limit-${d.id}`}>{t("admin.clubDrops.limit")}</label>
                <input
                  id={`limit-${d.id}`}
                  inputMode="numeric"
                  value={draft.limit}
                  onChange={(e) => set({ limit: e.target.value })}
                />
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn btn--secondary" onClick={() => saveItem(d.id)}>
                {t("admin.clubDrops.addItem")}
              </button>
              {d.emailSentAt ? (
                <span className="note">{t("admin.clubDrops.sent", { date: when(d.emailSentAt) })}</span>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (window.confirm(t("admin.clubDrops.sendConfirm")))
                      void api.sendClubDrop(d.id).then(setData, fail);
                  }}
                >
                  {t("admin.clubDrops.send")}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
