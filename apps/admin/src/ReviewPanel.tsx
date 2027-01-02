import type { Review } from "@kummie/contracts";
import { useState } from "react";
import { useAdmin } from "./context";

/** "Върни" with a note on what to change, and the last note with "Поправено" (D-127). */
export function ReviewPanel({
  review,
  live,
  busy,
  returnedKey = "admin.review.returnedOn",
  onReturn,
  onFixed,
}: {
  review: Review | null;
  live: boolean;
  busy: boolean;
  /** "Върната" fits an article and a group; a tour is "Върнато". */
  returnedKey?: "admin.review.returnedOn" | "admin.review.returnedOnTour";
  onReturn: (note: string) => Promise<boolean>;
  onFixed: () => void;
}) {
  const { t, locale } = useAdmin();
  const [note, setNote] = useState("");
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB", {
      dateStyle: "short",
      timeStyle: "short",
    });

  return (
    <div className="panel stack">
      <h3>{t("admin.review.title")}</h3>
      {review ? (
        <>
          <p className={review.fixedAt ? "ok" : "error"}>
            {review.fixedAt
              ? t("admin.review.fixedOn", { date: when(review.fixedAt) })
              : t(returnedKey, { date: when(review.returnedAt) })}
          </p>
          <p className="review-note">{review.note}</p>
          {review.fixedAt ? null : (
            <button type="button" className="btn" disabled={busy} onClick={onFixed}>
              {t("admin.review.markFixed")}
            </button>
          )}
        </>
      ) : null}
      <div className="field">
        <label htmlFor="review-note">{t("admin.review.note")}</label>
        <textarea
          id="review-note"
          rows={4}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {live ? <p className="note">{t("admin.review.liveHint")}</p> : null}
      <button
        type="button"
        className="btn btn--secondary"
        disabled={busy || note.trim().length < 3}
        onClick={() => void onReturn(note.trim()).then((ok) => ok && setNote(""))}
      >
        {t("admin.review.return")}
      </button>
    </div>
  );
}
