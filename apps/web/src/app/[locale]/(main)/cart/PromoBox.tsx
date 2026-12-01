"use client";

import type { Cart } from "@kummie/contracts";
import { formatMoney } from "@kummie/core";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { codeOf } from "@/lib/account";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { shopApi } from "@/lib/shop";

/**
 * Promo code in the cart (D-085): "Двойни Kummies" or "Двойна стойност" for members. The code is
 * spent only on an order it changes; otherwise it stays for later.
 */
export function PromoBox({ cart, onCart }: { cart: Cart; onCart: (cart: Cart) => void }) {
  const t = useT();
  const locale = useLocale();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const member = cart.kummies !== null;

  async function apply(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCart(await shopApi.applyPromo(code.trim()));
      setCode("");
    } catch (e) {
      const reason = codeOf(e)?.replace(/^promo_/, "");
      setError(
        t(
          `promo.problem.${reason === "not_found" || !reason ? "not_found" : reason}` as "promo.problem.not_found",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!member) {
    return (
      <p className="muted">
        {t("promo.signIn")} <Link href={href(locale, "/signin")}>{t("club.signInLink")}</Link>
      </p>
    );
  }

  if (cart.promo) {
    const promo = cart.promo;
    return (
      <div className="notice">
        <p>
          <strong>{promo.code}</strong> — {t(`promo.kind.${promo.kind}`)}
        </p>
        <p>
          {promo.problem
            ? t(`promo.problem.${promo.problem}`)
            : promo.applies
              ? t(`promo.applies.${promo.kind}`)
              : t(`promo.hint.${promo.kind}`)}
        </p>
        {promo.maxDiscountCents !== null && !promo.problem ? (
          <p className="muted">{t("promo.cap", { amount: formatMoney(promo.maxDiscountCents, locale) })}</p>
        ) : null}
        <button
          type="button"
          className="btn btn--secondary btn--small"
          onClick={() => shopApi.removePromo().then(onCart, () => undefined)}
        >
          {t("promo.remove")}
        </button>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={apply}>
      <div className="field">
        <label htmlFor="promo-code">{t("promo.label")}</label>
        <input
          id="promo-code"
          autoComplete="off"
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      {error ? (
        <p className="notice" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="submit" className="btn btn--secondary btn--small" disabled={busy || code.trim() === ""}>
          {t("promo.apply")}
        </button>
      </div>
    </form>
  );
}
