"use client";

import { INTL_LOCALE } from "@kummie/core";
import type { TombolaPage } from "@kummie/contracts";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Field } from "@/components/Field";
import { codeOf } from "@/lib/account";
import { useDemoStore } from "@/lib/demo-store";
import { LangTag } from "@/components/StaffText";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { shopApi } from "@/lib/shop";

/**
 * The quarterly Club tombola (D-080, D-084): free entry, no purchase, rules accepted by version.
 * Under 18 the entry counts only after a parent confirms from an e-mail link. No countdowns and
 * no pressure copy — just the dates, the prizes, the number of entries and the published results.
 */
export function TombolaView() {
  const t = useT();
  const locale = useLocale();
  const { hydrated, inAccount } = useDemoStore();
  const [page, setPage] = useState<TombolaPage | null | undefined>(undefined);
  const [accepted, setAccepted] = useState(false);
  const [parentEmail, setParentEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    shopApi.tombola(locale).then(setPage, () => setPage(null));
  }, [locale]);
  useEffect(() => {
    if (hydrated) load();
  }, [hydrated, load]);

  const when = (iso: string) =>
    new Date(iso).toLocaleDateString(INTL_LOCALE[locale], {
      timeZone: "Europe/Sofia",
      dateStyle: "long",
    });

  async function run(action: () => Promise<TombolaPage>) {
    setBusy(true);
    setError(null);
    try {
      setPage(await action());
    } catch (e) {
      const code = codeOf(e);
      setError(
        code === "tombola_rules_changed"
          ? t("tombola.error.rules")
          : code === "tombola_too_many"
            ? t("tombola.error.tooMany")
            : t("tombola.error"),
      );
      if (code === "tombola_rules_changed") load();
    } finally {
      setBusy(false);
    }
  }

  if (page === undefined) return <p role="status">…</p>;
  if (page === null) return <p className="notice">{t("tombola.error")}</p>;
  const current = page.current;
  const me = current?.me ?? null;
  const entry = me?.entry ?? null;

  function enter(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    void run(() => shopApi.enterTombola(current.id, locale, current.rulesVersion));
  }
  function sendParent(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    void run(() => shopApi.askParent(current.id, locale, parentEmail.trim()));
  }

  return (
    <>
      {current ? (
        <section className="panel">
          <h2 className="h3">{current.name}</h2>
          <p>
            {t("tombola.dates", {
              opens: when(current.opensAt),
              closes: when(current.closesAt),
              draw: when(current.drawAt),
            })}
          </p>
          <h3 className="h4">{t("tombola.prizes")}</h3>
          <ul>
            {current.prizes.map((prize, i) => (
              <li key={i}>{prize}</li>
            ))}
          </ul>
          <p className="muted">{t("tombola.entries", { count: current.entries })}</p>
          <details>
            <summary>{t("tombola.rules", { version: current.rulesVersion })}</summary>
            {current.rulesLang === locale ? null : <LangTag locale={locale} />}
            <div style={{ whiteSpace: "pre-wrap" }} lang={current.rulesLang}>
              {current.rules}
            </div>
          </details>

          {current.phase === "upcoming" ? (
            <p className="notice">{t("tombola.upcoming", { opens: when(current.opensAt) })}</p>
          ) : null}
          {current.phase === "closed" ? (
            <p className="notice">{t("tombola.closed", { draw: when(current.drawAt) })}</p>
          ) : null}

          {current.phase === "open" && hydrated && !inAccount ? (
            <p className="notice">
              {t("tombola.signIn")} <Link href={href(locale, "/signin")}>{t("club.signInLink")}</Link>
            </p>
          ) : null}

          {current.phase === "open" && me && !entry ? (
            <form onSubmit={enter} className="stack">
              <label className="check">
                <input
                  type="checkbox"
                  required
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>{t("tombola.accept")}</span>
              </label>
              <div className="row">
                <button type="submit" className="btn" disabled={busy || !accepted}>
                  {t("tombola.enter")}
                </button>
              </div>
            </form>
          ) : null}

          {entry ? (
            <div className="stack">
              <p className="lede">{t("tombola.entered", { number: entry.number })}</p>
              {me?.minor ? (
                <>
                  {entry.parent === "confirmed" ? (
                    <p>{t("tombola.parent.confirmed")}</p>
                  ) : entry.parent === "pending" ? (
                    <p>{t("tombola.parent.pending", { email: entry.parentEmail ?? "" })}</p>
                  ) : entry.parent === "withdrawn" ? (
                    <p>{t("tombola.parent.withdrawn")}</p>
                  ) : entry.parent === "expired" ? (
                    <p>{t("tombola.parent.expired", { email: entry.parentEmail ?? "" })}</p>
                  ) : (
                    <p>{t("tombola.minorLead")}</p>
                  )}
                  {current.phase === "open" && entry.parent !== "confirmed" ? (
                    <form onSubmit={sendParent} className="stack">
                      <Field
                        id="tombola-parent"
                        label={t("tombola.parentEmail")}
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="off"
                        value={parentEmail}
                        onChange={(e) => setParentEmail(e.target.value)}
                      />
                      <div className="row">
                        <button type="submit" className="btn btn--secondary" disabled={busy}>
                          {t("tombola.sendParent")}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </>
              ) : null}
              {current.phase === "open" ? (
                <div className="row">
                  <button
                    type="button"
                    className="btn btn--small btn--secondary"
                    disabled={busy}
                    onClick={() => void run(() => shopApi.withdrawTombola(current.id, locale))}
                  >
                    {t("tombola.withdraw")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {error ? (
            <p className="notice" role="alert">
              {error}
            </p>
          ) : null}
        </section>
      ) : (
        <p className="notice">{t("tombola.none")}</p>
      )}

      {page.results.length > 0 ? (
        <section>
          <h2>{t("tombola.results")}</h2>
          {page.results.map((result) => (
            <div key={result.id} className="panel">
              <p>
                <strong>
                  {t("tombola.result", {
                    name: result.name,
                    date: when(result.drawnAt),
                    count: result.validEntries,
                  })}
                </strong>
              </p>
              <ul>
                {result.winners.map((w) => (
                  <li key={`${w.prize}-${w.number}`}>
                    {t("tombola.winner", { prize: w.prize, number: w.number })}
                    {w.name ? ` — ${w.name}` : ""}
                  </li>
                ))}
              </ul>
              <p className="muted">{t("tombola.seed", { seed: result.seed })}</p>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}
