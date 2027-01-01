import { describe, expect, it } from "vitest";
import { DEFAULT_MARKETS, homeCountry, isMarketOpen, normaliseMarkets } from "./cart";

describe("markets (D-102)", () => {
  it("opens Bulgaria and Romania at launch", () => {
    expect(DEFAULT_MARKETS).toEqual(["BG", "RO"]);
    expect(isMarketOpen(DEFAULT_MARKETS, "RO")).toBe(true);
    expect(isMarketOpen(DEFAULT_MARKETS, "GR")).toBe(false);
    expect(isMarketOpen(["BG", "RO", "GR"], "GR")).toBe(true);
    expect(isMarketOpen(["BG", "PL"], "PL")).toBe(false);
  });

  it("keeps markets in the fixed order without duplicates or unknown codes", () => {
    expect(normaliseMarkets(["GR", "BG", "BG", "XX", "PL"])).toEqual(["BG", "GR"]);
  });
});

describe("homeCountry (D-120)", () => {
  it("is Romania on the Romanian site and Bulgaria elsewhere", () => {
    expect([homeCountry("bg"), homeCountry("en"), homeCountry("ro")]).toEqual(["BG", "BG", "RO"]);
  });
});
