import type { Comeback } from "@kummie/contracts";
import { contentLocale, type Locale } from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import { href } from "@/lib/paths";

/** "2027-02-14" → "14.02.2027" (Bulgarian day, as entered by staff). */
const day = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

/** Comebacks, always with their source (never invented, CLAUDE.md). */
export function ComebackList({
  items,
  locale,
  showGroup = true,
}: {
  items: readonly Comeback[];
  locale: Locale;
  showGroup?: boolean;
}) {
  if (items.length === 0) return <p className="muted">{t(locale, "comeback.none")}</p>;
  return (
    <ul className="groups">
      {items.map((c) => (
        <li key={c.id}>
          <div>
            {showGroup ? (
              c.groupPage ? (
                <Link href={href(locale, `/groups/${c.groupId}`)}>
                  <strong>{c.groupName}</strong>
                </Link>
              ) : (
                <strong>{c.groupName}</strong>
              )
            ) : null}
            <span>
              <time dateTime={c.date} className="label">
                {day(c.date)}
              </time>
              {c.time ? ` · ${t(locale, "comeback.time", { time: c.time })}` : ""} ·{" "}
              <span lang={contentLocale(locale)}>{c.title}</span>
            </span>
            <span className="muted">
              {t(locale, `comeback.kind.${c.kind}`)} ·{" "}
              <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                {t(locale, "comeback.source", { source: c.sourceName })}
              </a>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
