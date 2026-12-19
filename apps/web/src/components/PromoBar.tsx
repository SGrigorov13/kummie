"use client";

import { Fragment } from "react";
import { Star } from "@kummie/brand/react";
import { promoBarSegments } from "@kummie/core";
import { PROMO_DISMISSED_KEY } from "@/lib/promo";
import { useFreeShipping } from "@/lib/free-shipping";
import { useLocale, useT } from "@/lib/locale";
import { CloseIcon } from "./Icons";

/**
 * Site-wide promo bar, variant C "Chingu" (D-112): 48px, glow, mono, star in front, segments
 * separated by the brand star, dismissible (remembered). On a phone (< 640px) only one segment
 * is shown (M1). Rendered only by the (main) route group layout, so it never exists on
 * /[locale]/teen/** (D-019).
 */
function dismiss() {
  document.documentElement.dataset.promo = "off";
  try {
    localStorage.setItem(PROMO_DISMISSED_KEY, "1");
  } catch {
    // Hidden for this page view only.
  }
}

// TODO(D13): read the shop-hidden switch (D-103) once it exists; until then the shop is open.
const SHOP_HIDDEN = false;

export function PromoBar() {
  const t = useT();
  const locale = useLocale();
  // The free-delivery threshold of the cart's country (D-093): true for the customer reading it.
  const { countryName, amount } = useFreeShipping();
  const country = countryName.toLocaleUpperCase(locale === "bg" ? "bg-BG" : "en-GB");
  const segments = promoBarSegments({ teen: false, shopHidden: SHOP_HIDDEN });
  return (
    <section className="promo" aria-label={t("promoRegion")}>
      <div className="promo__inner">
        <Star className="promo__star" />
        <p className="promo__text">
          {segments.map((segment, i) => (
            <Fragment key={segment.key}>
              {i > 0 ? (
                <span className="promo__sep">
                  <Star className="promo__sep-star" />
                  <span className="sr-only"> · </span>
                </span>
              ) : null}
              <span className="promo__seg" data-mobile={segment.mobile ? "" : undefined}>
                {t(segment.key, { country, amount })}
              </span>
            </Fragment>
          ))}
        </p>
      </div>
      <button type="button" className="promo__close" onClick={dismiss} aria-label={t("dismiss")}>
        <CloseIcon />
      </button>
    </section>
  );
}
