import { describe, expect, it } from "vitest";
import { landedCosts, lineMargin, marginPercent } from "./margin";

describe("landed cost and margin", () => {
  it("spreads transport and duties over the lines by value, to the cent", () => {
    const costs = landedCosts(
      [
        { id: "a", qty: 2, unitCostCents: 1100 },
        { id: "b", qty: 1, unitCostCents: 800 },
      ],
      1000,
    );
    // Base 2200 + 800 = 3000; 1000 split 733 / 267.
    expect(costs.get("a")).toBe(2933);
    expect(costs.get("b")).toBe(1067);
    expect([...costs.values()].reduce((x, y) => x + y, 0)).toBe(4000);
  });

  it("counts only the units that were not refunded", () => {
    expect(
      lineMargin({ qty: 2, refundedQty: 1, lineTotalCents: 4998, vatCents: 833, landedCents: 2933 }),
    ).toEqual({
      units: 1,
      revenueCents: 2083,
      costCents: 1467,
      marginCents: 616,
    });
  });

  it("leaves the cost open while the goods are not ordered", () => {
    expect(
      lineMargin({ qty: 1, refundedQty: 0, lineTotalCents: 2499, vatCents: 417, landedCents: null }),
    ).toEqual({
      units: 1,
      revenueCents: 2082,
      costCents: null,
      marginCents: null,
    });
  });

  it("gives the margin share", () => {
    expect(marginPercent(616, 2083)).toBe(29.6);
    expect(marginPercent(0, 0)).toBeNull();
  });
});
