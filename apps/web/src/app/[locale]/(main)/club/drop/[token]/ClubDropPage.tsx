"use client";

import { INTL_LOCALE } from "@kummie/core";
import type { ClubDropView } from "@kummie/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useDemoStore } from "@/lib/demo-store";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { shopApi, useCart } from "@/lib/shop";

/**
 * KUMMIE Club Drop (D-080, D-081): limited items at a fixed price in Kummies, first come first
 * served; while it is open, Exclusive Exchange has no minimum order and delivery is free. Units left
 * come from real orders only.
 */
export function ClubDropPage({ token }: { token: string }) {
  const t = useT();
  const locale = useLocale();
  const { hydrated, inAccount } = useDemoStore();
  const { setCart } = useCart();
  const [drop, setDrop] = useState<ClubDropView | null | undefined>(undefined);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    shopApi.clubDrop(token).then(setDrop, () => setDrop(null));
  }, [token]);

  // Members open the drop for their cart, so its rules apply at checkout.
  useEffect(() => {
    if (!hydrated || !inAccount || !drop?.open) return;
    shopApi.enterClubDrop(token).then(setCart, () => undefined);
  }, [drop?.open, hydrated, inAccount, setCart, token]);

  if (drop === undefined) return <p role="status">…</p>;
  if (drop === null) return <p className="notice">{t("clubDrop.closed")}</p>;
  const until = new Date(drop.endsAt).toLocaleString(INTL_LOCALE[locale], {
    timeZone: "Europe/Sofia",
    dateStyle: "medium",
    timeStyle: "short",
  });

  async function add(variantId: string) {
    setCart(await shopApi.setLine({ variantId, qty: 1, add: true }));
    setAdded(variantId);
  }

  return (
    <div className="wrap section">
      <h1>{drop.name}</h1>
      {drop.open ? (
        <>
          <p className="lede">{t("clubDrop.open", { until })}</p>
          <p>{t("clubDrop.perks")}</p>
        </>
      ) : (
        <p className="notice">{t("clubDrop.closed")}</p>
      )}
      {drop.open && hydrated && !inAccount ? (
        <p className="notice">
          {t("clubDrop.signIn")} <Link href={href(locale, "/signin")}>{t("club.signInLink")}</Link>
        </p>
      ) : null}
      <ul className="lines">
        {drop.items.map((item) => (
          <li key={item.variantId} className="line">
            <div>
              <Link href={href(locale, `/shop/${item.slug}`)}>
                <strong>{item.title}</strong>
              </Link>
              <p className="muted">
                {item.version} ·{" "}
                {item.remaining > 0
                  ? t("clubDrop.remaining", { remaining: item.remaining, limit: item.unitLimit })
                  : t("clubDrop.soldOut")}
              </p>
            </div>
            <div className="stack">
              <strong>{t("exchange.price", { kummies: item.kummiesPrice })}</strong>
              {drop.open && inAccount && item.remaining > 0 ? (
                <button type="button" className="btn btn--small" onClick={() => add(item.variantId)}>
                  {added === item.variantId ? t("clubDrop.added") : t("clubDrop.add")}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Link className="btn btn--secondary" href={href(locale, "/cart")}>
        {t("cart")}
      </Link>
    </div>
  );
}
