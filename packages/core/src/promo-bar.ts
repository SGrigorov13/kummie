/**
 * Site-wide promo bar, variant C "Chingu" (D-112). Which segments it shows, in order, and which
 * one is left on a phone (M1: only the first segment marked `mobile`). Never on Teen routes
 * (D-019); in shop-hidden mode (D-103) it talks about the free Club instead of delivery.
 * The copy itself lives in `@kummie/i18n` under the same keys.
 */
export type PromoBarSegmentKey =
  | "promo.bar.chingu"
  | "promo.bar.delivery"
  | "promo.bar.kummies"
  | "promo.bar.clubFree"
  | "promo.bar.allInOne";

export type PromoBarSegment = { key: PromoBarSegmentKey; mobile: boolean };

export function promoBarSegments(options: { teen: boolean; shopHidden: boolean }): PromoBarSegment[] {
  if (options.teen) return [];
  if (options.shopHidden) {
    return [
      { key: "promo.bar.clubFree", mobile: true },
      { key: "promo.bar.allInOne", mobile: false },
    ];
  }
  return [
    { key: "promo.bar.chingu", mobile: false },
    { key: "promo.bar.delivery", mobile: true },
    { key: "promo.bar.kummies", mobile: false },
  ];
}
