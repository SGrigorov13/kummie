"use client";

import { INTL_LOCALE } from "@kummie/core";
import type { ParentView } from "@kummie/contracts";
import { type FormEvent, useEffect, useState } from "react";
import { Field } from "@/components/Field";
import { tokenFromHash } from "@/lib/account";
import { LangTag } from "@/components/StaffText";
import { useLocale, useT } from "@/lib/locale";
import { shopApi } from "@/lib/shop";

/**
 * A parent's consent for a minor's tombola entry (D-080, GDPR Art. 8): the rules, a declaration
 * with the parent's name (time, IP and rules version are recorded by the server), withdrawing at
 * any time, and — if the child won — confirming that the prize is sent to the parent.
 */
export function ParentConsentView() {
  const t = useT();
  const locale = useLocale();
  // Read once on the client: the token lives in the #fragment, never sent to any server.
  const [token] = useState(() => tokenFromHash());
  const [view, setView] = useState<ParentView | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    (token ? shopApi.parentView(token) : Promise.reject(new Error("no token"))).then(setView, () =>
      setView(null),
    );
  }, [token]);

  async function run(action: () => Promise<ParentView>) {
    setBusy(true);
    setFailed(false);
    try {
      setView(await action());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (view === undefined) return <p role="status">…</p>;
  if (view === null) return <p className="notice">{t("tombolaParent.invalid")}</p>;
  const draw = new Date(view.drawAt).toLocaleDateString(INTL_LOCALE[locale], {
    timeZone: "Europe/Sofia",
    dateStyle: "long",
  });
  const child = view.child;

  function confirm(e: FormEvent) {
    e.preventDefault();
    void run(() => shopApi.parentConfirm(token, name.trim()));
  }

  return (
    <div className="stack">
      {view.prize ? (
        <section className="panel">
          <p className="lede">{t("tombolaParent.prize", { child, prize: view.prize.name })}</p>
          {view.prize.confirmed ? (
            <p>{t("tombolaParent.prizeConfirmed")}</p>
          ) : (
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void run(() => shopApi.parentPrize(token))}
              >
                {t("tombolaParent.prizeConfirm")}
              </button>
            </div>
          )}
        </section>
      ) : null}

      <p className="lede">{t("tombolaParent.lead", { child, tombola: view.tombola, draw })}</p>
      <ul>
        {view.prizes.map((prize, i) => (
          <li key={i}>{prize}</li>
        ))}
      </ul>
      <details open={view.consent === "pending"}>
        <summary>{t("tombola.rules", { version: view.rulesVersion })}</summary>
        {view.rulesLang === locale ? null : <LangTag locale={locale} />}
        <div style={{ whiteSpace: "pre-wrap" }} lang={view.rulesLang}>
          {view.rules}
        </div>
      </details>

      {view.consent === "pending" && !view.prize ? (
        <form onSubmit={confirm} className="stack">
          <Field
            id="parent-name"
            label={t("tombolaParent.name")}
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label className="check">
            <input
              type="checkbox"
              required
              checked={declared}
              onChange={(e) => setDeclared(e.target.checked)}
            />
            <span>{t("tombolaParent.declaration", { child })}</span>
          </label>
          <div className="row">
            <button type="submit" className="btn" disabled={busy || !declared}>
              {t("tombolaParent.confirm")}
            </button>
          </div>
        </form>
      ) : null}
      {view.consent === "confirmed" ? (
        <>
          <p>{t("tombolaParent.confirmed", { child })}</p>
          {!view.prize ? (
            <div className="row">
              <button
                type="button"
                className="btn btn--secondary btn--small"
                disabled={busy}
                onClick={() => void run(() => shopApi.parentWithdraw(token))}
              >
                {t("tombolaParent.withdraw")}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {view.consent === "withdrawn" ? <p>{t("tombolaParent.withdrawn")}</p> : null}
      {view.consent === "expired" ? <p>{t("tombolaParent.expired", { child })}</p> : null}
      {view.consent === "closed" && !view.prize ? <p>{t("tombolaParent.closed")}</p> : null}
      {failed ? (
        <p className="notice" role="alert">
          {t("tombola.error")}
        </p>
      ) : null}
    </div>
  );
}
