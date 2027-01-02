import { ApiRequestError, NumberingRangeInput, type NumberingSeries } from "@kummie/contracts";
import { formatDocNumber, isOwnSeries } from "@kummie/core";
import { useEffect, useState } from "react";
import { api, useAdmin } from "./context";

/** Warn when less than this share of the range is left. */
const LOW_SHARE = 0.05;

/**
 * Settings → Company → Document numbering (D-067, D-131): the owner's range for each series. Until a
 * series has its own, it shares the numbers of another; after its first document only the end moves.
 */
export function NumberingSettings() {
  const { t } = useAdmin();
  const [items, setItems] = useState<NumberingSeries[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { first: string; end: string }>>({});
  const [message, setMessage] = useState<{ series: NumberingSeries["series"]; text: string } | null>(null);

  useEffect(() => {
    api.getNumbering().then((list) => {
      setItems(list.items);
      setDrafts(
        Object.fromEntries(
          list.items.map((s) => [
            s.series,
            {
              first: s.firstNumber ? String(s.firstNumber) : "",
              end: s.endNumber ? String(s.endNumber) : "",
            },
          ]),
        ),
      );
    });
  }, []);

  if (!items) return <p>{t("admin.loading")}</p>;

  async function save(series: NumberingSeries["series"]) {
    const say = (text: string) => setMessage({ series, text });
    const draft = drafts[series];
    const checked = NumberingRangeInput.safeParse({
      // A series that started without a range started from 1.
      firstNumber: Number(draft?.first || (items?.find((s) => s.series === series)?.locked ? 1 : 0)),
      endNumber: Number(draft?.end),
    });
    if (!checked.success) {
      say(t("admin.numberingSaveFailed"));
      return;
    }
    try {
      setItems((await api.saveNumbering(series, checked.data)).items);
      say(t("admin.saved"));
    } catch (e) {
      const code = e instanceof ApiRequestError ? e.body?.error : null;
      say(
        t(
          code === "range_overlap"
            ? "admin.numberingOverlap"
            : code === "range_used"
              ? "admin.numberingUsed"
              : "admin.numberingSaveFailed",
        ),
      );
    }
  }

  return (
    <section className="panel stack">
      <h2>{t("admin.numberingTitle")}</h2>
      <p className="note">{t("admin.numberingLead")}</p>
      {items.map((s) => {
        const draft = drafts[s.series] ?? { first: "", end: "" };
        const size = (s.endNumber ?? 9_999_999_999) - (s.firstNumber ?? 1) + 1;
        return (
          <div key={s.series} className="stack">
            {s.series === "order" ? (
              <>
                <h2>{t("admin.numberingOwnTitle")}</h2>
                <p className="note">{t("admin.numberingOwnLead")}</p>
              </>
            ) : null}
            <h3>{t(`admin.numberingSeries.${s.series}`)}</h3>
            {s.series === "debit_note" ? <p className="note">{t("admin.numberingDebitNote")}</p> : null}
            {s.locked ? <p className="note">{t("admin.numberingLocked")}</p> : null}
            <div className="grid-2">
              <div className="field">
                <label htmlFor={`num-${s.series}-first`}>{t("admin.numberingFirst")}</label>
                <input
                  id={`num-${s.series}-first`}
                  inputMode="numeric"
                  value={s.locked && !draft.first ? "1" : draft.first}
                  readOnly={s.locked}
                  onChange={(e) => setDrafts({ ...drafts, [s.series]: { ...draft, first: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor={`num-${s.series}-end`}>{t("admin.numberingEnd")}</label>
                <input
                  id={`num-${s.series}-end`}
                  inputMode="numeric"
                  value={draft.end}
                  onChange={(e) => setDrafts({ ...drafts, [s.series]: { ...draft, end: e.target.value } })}
                />
              </div>
            </div>
            {isOwnSeries(s.series) && !s.firstNumber ? (
              <p className="note">
                {s.lastIssued ? `${t("admin.numberingOwnLast", { last: s.lastIssued })} ` : ""}
                {t(s.series === "delivery" ? "admin.numberingDeliveryDefault" : "admin.numberingOwnDefault")}
              </p>
            ) : s.firstNumber && !s.locked ? (
              <p className="note">
                {t("admin.numberingUnused", { remaining: s.remaining.toLocaleString("bg-BG") })}
              </p>
            ) : s.lastIssued ? (
              <p className="note">
                {t("admin.numberingState", {
                  last: isOwnSeries(s.series) ? s.lastIssued : formatDocNumber(s.lastIssued),
                  remaining: s.remaining.toLocaleString("bg-BG"),
                })}
              </p>
            ) : s.sharedWith ? (
              <p className="note">
                {t("admin.numberingShared", { series: t(`admin.numberingSeries.${s.sharedWith}`) })}
              </p>
            ) : !s.firstNumber ? (
              <p className="note">{t("admin.numberingDefault")}</p>
            ) : null}
            {!s.sharedWith && s.remaining < size * LOW_SHARE ? (
              <p className="warning" role="alert">
                {t(
                  s.remaining > 0
                    ? "admin.numberingLow"
                    : isOwnSeries(s.series)
                      ? "admin.numberingOwnEmpty"
                      : "admin.numberingEmpty",
                )}
              </p>
            ) : null}
            <div className="row">
              <button type="button" className="btn btn--secondary" onClick={() => save(s.series)}>
                {t("admin.save")}
              </button>
            </div>
            {message?.series === s.series ? <p role="status">{message.text}</p> : null}
          </div>
        );
      })}
    </section>
  );
}
