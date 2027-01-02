"use client";

import type { Group } from "@kummie/contracts";
import { GENERATIONS, type Generation } from "@kummie/core";
import Link from "next/link";
import { useState } from "react";
import { useDemoStore } from "@/lib/demo-store";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";

/**
 * Follow / following for one group (kept in the account for members, M3). With a name it is the
 * page's main button: "Следвай {group}".
 */
export function FollowButton({ groupId, groupName }: { groupId: string; groupName?: string }) {
  const t = useT();
  const { state, toggleFollow } = useDemoStore();
  const following = state.follows.includes(groupId);
  const label = groupName
    ? t(following ? "followingGroup" : "followGroup", { group: groupName })
    : t(following ? "following" : "follow");
  return (
    <button
      type="button"
      className={groupName && !following ? "btn" : "btn btn--secondary btn--small"}
      aria-pressed={following}
      onClick={() => toggleFollow(groupId)}
    >
      {label}
    </button>
  );
}

/**
 * Group metadata only (names, generation) — no logos, photos or artwork. A group's own page opens
 * once an editor has checked it (D-012).
 */
export function GroupsView({ groups }: { groups: readonly Group[] }) {
  const t = useT();
  const locale = useLocale();
  const [gen, setGen] = useState<Generation | "all">("all");
  const list = groups.filter((group) => gen === "all" || group.generation === gen);
  return (
    <>
      <div className="filters" role="group" aria-label={t("gen")}>
        <button type="button" className="chip" aria-pressed={gen === "all"} onClick={() => setGen("all")}>
          {t("all")}
        </button>
        {GENERATIONS.map((generation) => (
          <button
            key={generation}
            type="button"
            className="chip"
            aria-pressed={gen === generation}
            onClick={() => setGen(generation)}
          >
            {t("genN", { n: generation })}
          </button>
        ))}
      </div>
      <p className="muted" role="status">
        {t("groups")}: {list.length}
      </p>
      <ul className="groups">
        {list.map((group) => (
          <li key={group.id}>
            <div>
              {group.editorialCheck ? (
                <strong>{group.name}</strong>
              ) : (
                <Link href={href(locale, `/groups/${group.id}`)}>
                  <strong>{group.name}</strong>
                </Link>
              )}
              <span className="muted">
                {group.aka ? `${group.aka} · ` : ""}
                {t("genN", { n: group.generation })}
              </span>
              {group.editorialCheck ? <span className="label">{t("editorialCheck")}</span> : null}
            </div>
            <FollowButton groupId={group.id} />
          </li>
        ))}
      </ul>
    </>
  );
}
