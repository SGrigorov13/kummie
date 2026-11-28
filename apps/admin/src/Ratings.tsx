import { ApiRequestError, type RatingList } from "@kummie/contracts";
import { useEffect, useState } from "react";
import { api, useAdmin } from "./context";

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/**
 * Admin → Оценки (D-072): every rating with the average and the spread — none filtered out. Low
 * ones (1–3) are put right with the customer and marked with what was done.
 */
export function Ratings() {
  const { t, locale } = useAdmin();
  const [lowOnly, setLowOnly] = useState(false);
  const [data, setData] = useState<RatingList | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api.ratings(lowOnly).then(setData);
  }, [lowOnly]);

  if (!data) return <p>{t("admin.loading")}</p>;
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale === "bg" ? "bg-BG" : "en-GB");

  async function handled(id: string) {
    const note = notes[id]?.trim() ?? "";
    if (note.length < 3) {
      setMessage({ kind: "error", text: t("admin.checkFields", { fields: t("admin.ratings.handledNote") }) });
      return;
    }
    try {
      await api.ratingHandled(id, { note });
      setData(await api.ratings(lowOnly));
      setMessage({ kind: "ok", text: t("admin.saved") });
    } catch (e) {
      setMessage({
        kind: "error",
        text: t("admin.saveFailed", {
          message: e instanceof ApiRequestError ? (e.body?.message ?? e.message) : String(e),
        }),
      });
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.ratings.lead")}</p>
      {data.count > 0 ? (
        <p>
          <strong>
            {t("admin.ratings.summary", {
              average: (data.average ?? 0).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB"),
              count: data.count,
            })}
          </strong>{" "}
          · {[5, 4, 3, 2, 1].map((n) => `${n}★ ${data.distribution[n - 1] ?? 0}`).join(" · ")}
        </p>
      ) : (
        <p>{t("admin.ratings.none")}</p>
      )}
      <label>
        <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />{" "}
        {t("admin.ratings.lowOnly")}
      </label>
      {message ? (
        <p className={message.kind === "ok" ? "ok" : "error"} role="status">
          {message.text}
        </p>
      ) : null}
      <ul className="checklist">
        {data.items.map((r) => (
          <li key={r.id} className="panel stack">
            <div>
              <strong className={r.low ? "error" : undefined}>{stars(r.stars)}</strong> · {r.orderNumber} ·{" "}
              {r.name} ({r.email}) · {date(r.updatedAt)}
            </div>
            {r.comment ? <p>{r.comment}</p> : null}
            {r.handledAt ? (
              <p className="note">{t("admin.ratings.handled", { note: r.handledNote ?? "" })}</p>
            ) : r.low ? (
              <>
                <div className="field">
                  <label htmlFor={`handled-${r.id}`}>{t("admin.ratings.handledNote")}</label>
                  <textarea
                    id={`handled-${r.id}`}
                    rows={2}
                    value={notes[r.id] ?? ""}
                    onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                  />
                </div>
                <div className="row">
                  <button type="button" className="btn btn--secondary" onClick={() => handled(r.id)}>
                    {t("admin.ratings.markHandled")}
                  </button>
                </div>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
