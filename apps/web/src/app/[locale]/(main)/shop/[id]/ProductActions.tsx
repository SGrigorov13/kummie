"use client";

import { exchangeKummies, formatMoney } from "@kummie/core";
import { useEffect, useRef, useState } from "react";
import { Price } from "@/components/Price";
import { codeOf } from "@/lib/account";
import { useDemoStore } from "@/lib/demo-store";
import { useLocale, useT } from "@/lib/locale";
import { shopApi, useCart } from "@/lib/shop";
import { useVersionChoice, type Variant } from "./VersionChoice";

/** More versions than this go in a drop-down list. */
const MAX_VERSION_BUTTONS = 6;

/** How long "Добавено" stands in place of the price. */
const ADDED_MS = 2500;

/** Version choice (when there is more than one), add to cart, wishlist and "I have it". */
export function ProductActions({
  slug,
  exchangeOnly,
  preOrder,
}: {
  slug: string;
  exchangeOnly: boolean;
  preOrder: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const { state, toggleWishlist, toggleOwned } = useDemoStore();
  const { setCart } = useCart();
  const { variants, variant, choose } = useVersionChoice();
  const variantId = variant?.id ?? "";
  // No supplier has it right now (D-063): say so, never let it into the cart.
  const soldOut = !(variant?.available ?? false);
  const [status, setStatus] = useState<"idle" | "adding" | "added" | "failed" | "members">("idle");
  useEffect(() => {
    if (status !== "added") return;
    const timer = setTimeout(() => setStatus("idle"), ADDED_MS);
    return () => clearTimeout(timer);
  }, [status]);
  const pick = (id: string) => {
    choose(id);
    setStatus("idle");
  };
  const wished = state.wishlist.includes(slug);
  const owned = state.owned.includes(slug);

  // On a phone the price and the button follow at the bottom once the real button is off the screen.
  const mainButton = useRef<HTMLButtonElement>(null);
  const [barShown, setBarShown] = useState(false);
  useEffect(() => {
    const button = mainButton.current;
    if (!button) return;
    const observer = new IntersectionObserver(([entry]) => setBarShown(!entry?.isIntersecting));
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  async function addToCart() {
    setStatus("adding");
    try {
      setCart(await shopApi.setLine({ variantId, qty: 1, add: true }));
      setStatus("added");
    } catch (e) {
      setStatus(codeOf(e) === "members_only" ? "members" : "failed");
    }
  }

  const amount = (v: Variant) =>
    exchangeOnly
      ? t("exchange.price", { kummies: exchangeKummies(v.priceCents) })
      : formatMoney(v.priceCents, locale);
  const message =
    status === "added"
      ? t("added")
      : status === "members"
        ? t("exchange.signIn")
        : status === "failed"
          ? t("shop.unavailable")
          : "";

  return (
    <>
      {variants.length > MAX_VERSION_BUTTONS ? (
        <label className="select">
          <span>{t("version")}</span>
          <select value={variantId} onChange={(e) => pick(e.target.value)}>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.version} — {amount(v)}
                {v.available ? "" : ` — ${t("shop.outOfStock")}`}
              </option>
            ))}
          </select>
        </label>
      ) : variants.length > 1 ? (
        <fieldset className="fieldset versions">
          <legend>{t("product.version")}</legend>
          {variants.map((v) => (
            <label key={v.id} className="version">
              <input
                type="radio"
                name="version"
                className="sr-only"
                checked={v.id === variantId}
                disabled={!v.available}
                onChange={() => pick(v.id)}
              />
              <span className="version__name">{v.version}</span>
              <span>{v.available ? amount(v) : t("shop.outOfStock")}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="row">
        <button
          ref={mainButton}
          type="button"
          className="btn"
          disabled={status === "adding" || !variantId || soldOut}
          onClick={addToCart}
        >
          {soldOut ? t("shop.outOfStock") : t("add")}
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          aria-pressed={wished}
          onClick={() => toggleWishlist(slug)}
        >
          {t("wishlist")}
          {wished ? " ✓" : ""}
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          aria-pressed={owned}
          onClick={() => toggleOwned(slug)}
        >
          {t("owned")}
          {owned ? " ✓" : ""}
        </button>
      </div>
      <p className={status === "failed" ? "notice" : "muted"} role="status">
        {message}
      </p>
      {barShown && variant && !soldOut ? (
        <div className="buybar">
          {message ? (
            <p aria-hidden="true">{message}</p>
          ) : (
            <Price
              cents={variant.priceCents}
              locale={locale}
              kummiesOnly={exchangeOnly}
              note={preOrder ? t("product.preOrder") : undefined}
            />
          )}
          <button type="button" className="btn" disabled={status === "adding"} onClick={addToCart}>
            {t("add")}
          </button>
        </div>
      ) : null}
    </>
  );
}
