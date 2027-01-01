"use client";

import { contentLocale, INTL_LOCALE } from "@kummie/core";
import type { PollView } from "@kummie/contracts";
import { t as message, translator } from "@kummie/i18n";
import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { codeOf } from "@/lib/account";
import { useLocale } from "@/lib/locale";
import { href } from "@/lib/paths";
import { shopApi } from "@/lib/shop";

/**
 * A Magazine poll (M4 part 4, D-088): members vote once; results show after the vote and for
 * everyone when the poll closes. Only totals exist — not who chose what. Never on Chingu Desk.
 */
export function PollCard({
  id,
  initial,
  refresh = false,
}: {
  id: string;
  initial?: PollView;
  /** `initial` came from a shared page (a guest's view): ask again for this member's own vote. */
  refresh?: boolean;
}) {
  const locale = useLocale();
  // Polls are in Bulgarian and English only; on /ro/ the whole card is in English (D-115).
  const content = contentLocale(locale);
  const t = useMemo(() => translator(content), [content]);
  const [poll, setPoll] = useState<PollView | null>(initial ?? null);
  const [choice, setChoice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!initial || refresh) shopApi.poll(id, content).then(setPoll, () => undefined);
  }, [id, initial, refresh, content]);

  if (!poll) return null;
  const until = new Date(poll.closesAt).toLocaleDateString(INTL_LOCALE[content], {
    timeZone: "Europe/Sofia",
    dateStyle: "long",
  });
  const results = poll.totalVotes !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (choice === null) return;
    setBusy(true);
    setError(null);
    try {
      setPoll(await shopApi.votePoll(id, content, choice));
    } catch (e) {
      setError(codeOf(e) === "poll_already_voted" ? t("poll.already") : t("poll.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel poll" lang={content} aria-labelledby={`poll-${id}`}>
      <p className="label">{t("poll.title")}</p>
      <h3 id={`poll-${id}`} className="h4">
        {poll.question}
      </h3>
      <p className="muted">{poll.open ? t("poll.until", { date: until }) : t("poll.closed")}</p>
      {results ? (
        <>
          {poll.voted ? <p>{t("poll.voted")}</p> : null}
          <ul className="poll__results">
            {poll.options.map((o, i) => (
              <li key={i}>
                <span>{o.label}</span>
                <span className="poll__bar" style={{ width: `${o.percent ?? 0}%` }} aria-hidden="true" />
                <strong>{o.percent ?? 0}%</strong>
              </li>
            ))}
          </ul>
          <p className="muted">{t("poll.total", { count: poll.totalVotes ?? 0 })}</p>
        </>
      ) : poll.open && poll.voted === false ? (
        <form onSubmit={submit} className="stack">
          <fieldset className="stack">
            <legend className="sr-only">{poll.question}</legend>
            {poll.options.map((o, i) => (
              <label key={i} className="check">
                <input
                  type="radio"
                  name={`poll-${id}`}
                  checked={choice === i}
                  onChange={() => setChoice(i)}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </fieldset>
          <div className="row">
            <button type="submit" className="btn btn--small" disabled={busy || choice === null}>
              {t("poll.vote")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <ul className="plain">
            {poll.options.map((o, i) => (
              <li key={i}>{o.label}</li>
            ))}
          </ul>
          {poll.open && poll.voted === null ? (
            <p className="muted">
              {t("poll.signIn")} <Link href={href(locale, "/signin")}>{t("club.signInLink")}</Link>
            </p>
          ) : null}
          <p className="muted">{t("poll.hidden")}</p>
        </>
      )}
      {error ? (
        <p className="notice" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** The current polls (with the member's own vote state), newest open first. */
export function PollsSection({ limit = 6, title = true }: { limit?: number; title?: boolean }) {
  const locale = useLocale();
  const content = contentLocale(locale);
  const [items, setItems] = useState<PollView[]>([]);
  useEffect(() => {
    shopApi.polls(content).then(
      (list) => setItems(list.items.slice(0, limit)),
      () => undefined,
    );
  }, [limit, content]);
  if (items.length === 0) return null;
  return (
    <div className="stack" lang={content}>
      {title ? <h2>{message(content, "poll.list")}</h2> : null}
      {items.map((poll) => (
        <PollCard key={poll.id} id={poll.id} initial={poll} />
      ))}
    </div>
  );
}
