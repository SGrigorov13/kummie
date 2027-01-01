"use client";

import type { Group } from "@kummie/contracts";
import { CATEGORIES } from "@kummie/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { catalogueApi } from "@/lib/shop";
import { CloseIcon } from "./Icons";
import { Sheet } from "./Sheet";

/** The last searches, in this browser only. */
const RECENT_KEY = "kummie-searches";
const MAX_RECENT = 5;
const MAX_GROUPS = 8;

function readRecent(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((q) => typeof q === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecent(list: string[]) {
  try {
    if (list.length > 0) localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    // Storage blocked: nothing is remembered.
  }
}

/** Full-screen search on the phone. */
export function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} label={t("search")}>
      <SearchBody onClose={onClose} />
    </Sheet>
  );
}

function SearchBody({ onClose }: { onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(readRecent);
  const [groups, setGroups] = useState<Group[]>([]);

  useEffect(() => {
    catalogueApi.listGroups().then(
      (r) => setGroups(r.items.filter((g) => !g.editorialCheck)),
      () => undefined,
    );
  }, []);

  const shopPath = (q: string) => href(locale, `/shop?q=${encodeURIComponent(q)}`);
  const remember = (q: string) => saveRecent([q, ...readRecent().filter((old) => old !== q)]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    remember(q);
    router.push(shopPath(q));
    onClose();
  }

  const wanted = query.trim().toLocaleLowerCase();
  const shown = groups
    .filter((g) => `${g.name} ${g.aka ?? ""}`.toLocaleLowerCase().includes(wanted))
    .slice(0, MAX_GROUPS);

  return (
    <>
      <div className="sheet__head">
        {/* First in the panel, so it gets the focus and the keyboard opens. */}
        <form className="sheet__search" role="search" onSubmit={onSubmit}>
          <input
            type="search"
            enterKeyHint="search"
            aria-label={t("search")}
            placeholder={t("searchPh")}
            autoComplete="off"
            maxLength={100}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit" className="btn btn--small">
            {t("searchSubmit")}
          </button>
        </form>
        <button type="button" className="icon-btn" aria-label={t("close")} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      {recent.length > 0 && !wanted ? (
        <section>
          <div className="section-head">
            <h2 className="h3">{t("search.recent")}</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                saveRecent([]);
                setRecent([]);
              }}
            >
              {t("search.clear")}
            </button>
          </div>
          <ul className="sheet__links">
            {recent.map((q) => (
              <li key={q}>
                <Link href={shopPath(q)} onClick={() => remember(q)}>
                  {q}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {wanted ? null : (
        <section>
          <h2 className="h3">{t("categoriesTitle")}</h2>
          <ul className="sheet__langs">
            {CATEGORIES.map((category) => (
              <li key={category.id}>
                <Link className="chip" href={href(locale, `/shop?cat=${category.id}`)}>
                  {category[locale]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {shown.length > 0 ? (
        <section>
          <h2 className="h3">{t("groups")}</h2>
          <ul className="sheet__links">
            {shown.map((group) => (
              <li key={group.id}>
                <Link href={href(locale, `/groups/${group.id}`)}>{group.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
