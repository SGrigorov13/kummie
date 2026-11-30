import { describe, expect, it } from "vitest";
import { dropOpen, dropRemaining, kummiesValueCents } from "./club-drop";

describe("Club Drop", () => {
  const drop = { startsAt: new Date("2027-04-20T07:00:00Z"), endsAt: new Date("2027-04-23T07:00:00Z") };

  it("is open from the start until (not including) the end", () => {
    expect(dropOpen(drop, new Date("2027-04-20T06:59:59Z"))).toBe(false);
    expect(dropOpen(drop, new Date("2027-04-20T07:00:00Z"))).toBe(true);
    expect(dropOpen(drop, new Date("2027-04-23T07:00:00Z"))).toBe(false);
  });

  it("counts what is left of a limited item, never below zero", () => {
    expect(dropRemaining(10, 7)).toBe(3);
    expect(dropRemaining(10, 12)).toBe(0);
  });

  it("values a promo price in Kummies in euro", () => {
    expect(kummiesValueCents(300)).toBe(1500);
  });
});
