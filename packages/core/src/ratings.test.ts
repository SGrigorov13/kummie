import { describe, expect, it } from "vitest";
import { isLowRating, ratingOpenUntil, ratingSummary } from "./ratings";

describe("order ratings", () => {
  it("treats 1–3 stars as low", () => {
    expect([1, 2, 3, 4, 5].map(isLowRating)).toEqual([true, true, true, false, false]);
  });

  it("stays open 30 days after delivery", () => {
    expect(ratingOpenUntil("2026-11-29")).toBe("2026-12-29");
  });

  it("counts every rating, low ones included", () => {
    expect(ratingSummary([5, 5, 4, 1])).toEqual({ count: 4, average: 3.8, distribution: [1, 0, 0, 1, 2] });
    expect(ratingSummary([])).toEqual({ count: 0, average: null, distribution: [0, 0, 0, 0, 0] });
    expect(() => ratingSummary([6])).toThrow();
  });
});
