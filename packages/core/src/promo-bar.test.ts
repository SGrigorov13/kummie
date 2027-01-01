import { describe, expect, it } from "vitest";
import { freeShippingFromCents } from "./cart";
import { promoBarSegments } from "./promo-bar";

describe("promo bar (D-112)", () => {
  it("shows Chingu ★ delivery ★ Kummies, and only the delivery segment on a phone", () => {
    const segments = promoBarSegments({ teen: false, shopHidden: false });
    expect(segments.map((s) => s.key)).toEqual([
      "promo.bar.chingu",
      "promo.bar.delivery",
      "promo.bar.kummies",
    ]);
    expect(segments.filter((s) => s.mobile).map((s) => s.key)).toEqual(["promo.bar.delivery"]);
  });

  it("talks about the free Club when the shop is hidden (D-103), one segment on a phone", () => {
    const segments = promoBarSegments({ teen: false, shopHidden: true });
    expect(segments.map((s) => s.key)).toEqual(["promo.bar.clubFree", "promo.bar.allInOne"]);
    expect(segments.filter((s) => s.mobile)).toHaveLength(1);
  });

  it("is never shown on Teen routes", () => {
    expect(promoBarSegments({ teen: true, shopHidden: false })).toEqual([]);
    expect(promoBarSegments({ teen: true, shopHidden: true })).toEqual([]);
  });

  it("uses the country threshold: BG and RO from €60, GR from €80 (D-093)", () => {
    expect(freeShippingFromCents("BG")).toBe(6000);
    expect(freeShippingFromCents("RO")).toBe(6000);
    expect(freeShippingFromCents("GR")).toBe(8000);
  });
});
