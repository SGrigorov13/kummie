"use client";

import type { KummiesAccount, ProductCard as CardData } from "@kummie/contracts";
import { formatMoney, KUMMIES_VALIDITY_MONTHS } from "@kummie/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductCard } from "@/components/ProductCard";
import { ShareLink } from "@/components/ShareLink";
import { accountApi } from "@/lib/account";
import { useDemoStore } from "@/lib/demo-store";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { catalogueApi, useShopHidden } from "@/lib/shop";

/** How many groups and wished products feed the suggestions, and how many are shown. */
const MAX_GROUPS = 4;
const MAX_WISHED = 5;
const MAX_SUGGESTIONS = 8;

/**
 * Клуб (M3, D-066, D-077): the member's real Kummies, the size of their lists and "За теб" —
 * products from followed groups and the groups of wished products. Suggestions come only from the
 * catalogue: no invented stock or dates. Guests see how to join (free).
 */
export function ClubView() {
  const t = useT();
  const locale = useLocale();
  const { state, hydrated, inAccount } = useDemoStore();
  const shopHidden = useShopHidden();
  const [kummies, setKummies] = useState<KummiesAccount | null>(null);
  const [suggestions, setSuggestions] = useState<CardData[] | null>(null);

  useEffect(() => {
    if (!inAccount) return;
    accountApi.kummies().then(setKummies, () => setKummies(null));
  }, [inAccount]);

  useEffect(() => {
    if (!hydrated || shopHidden) return;
    let cancelled = false;
    (async () => {
      const wishedGroups = await Promise.all(
        state.wishlist.slice(0, MAX_WISHED).map((slug) =>
          catalogueApi.getProduct(slug).then(
            (p) => p.groupId,
            () => null,
          ),
        ),
      );
      const groups = [...new Set([...state.follows, ...wishedGroups.filter((g): g is string => !!g)])].slice(
        0,
        MAX_GROUPS,
      );
      const lists = await Promise.all(
        groups.map((group) =>
          catalogueApi.listProducts({ group, pageSize: 6 }).then(
            (r) => r.items,
            () => [],
          ),
        ),
      );
      const seen = new Set([...state.wishlist, ...state.owned]);
      const picked: CardData[] = [];
      for (const card of lists.flat()) {
        if (seen.has(card.slug) || card.isDemo) continue;
        seen.add(card.slug);
        picked.push(card);
        if (picked.length === MAX_SUGGESTIONS) break;
      }
      if (!cancelled) setSuggestions(picked);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, shopHidden, state.follows, state.owned, state.wishlist]);

  return (
    <>
      {inAccount ? (
        <section className="panel">
          <h2 className="h3">{t("club.title")}</h2>
          {kummies ? (
            <p className="lede">
              {t("club.balance", {
                count: kummies.balance,
                amount: formatMoney(kummies.usableCents, locale),
              })}
            </p>
          ) : null}
          <p className="muted">{t("kummiesValidity", { months: KUMMIES_VALIDITY_MONTHS })}</p>
          <p>
            {t("club.lists", {
              wishlist: state.wishlist.length,
              owned: state.owned.length,
              follows: state.follows.length,
            })}
          </p>
          <Link href={href(locale, "/account")}>{t("club.seeAll")}</Link>
        </section>
      ) : (
        <section className="panel">
          <p>{t("club.signIn")}</p>
          <Link className="btn" href={href(locale, "/signin")}>
            {t("club.signInLink")}
          </Link>
        </section>
      )}

      <section className="panel">
        <h2 className="h3">{t("tombola.title")}</h2>
        <p>{t("tombola.lead")}</p>
        <Link href={href(locale, "/club/tombola")}>{t("tombola.title")}</Link>
      </section>

      <p>
        <ShareLink url={href(locale, "/club")} title="KUMMIE Club" />
      </p>

      {shopHidden ? null : <h2>{t("club.forYou")}</h2>}
      {shopHidden ? null : suggestions && suggestions.length > 0 ? (
        <>
          <p className="muted">{t("club.forYouLead")}</p>
          <div className="grid">
            {suggestions.map((p) => (
              <ProductCard key={p.slug} product={p} locale={locale} />
            ))}
          </div>
        </>
      ) : suggestions ? (
        <p className="muted">{t("club.forYouEmpty")}</p>
      ) : null}
    </>
  );
}
