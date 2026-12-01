import { describe, expect, it } from "vitest";
import {
  kummiesForDiscount,
  normalisePromoCode,
  parseAudience,
  promoApplies,
  promoEffects,
  promoProblem,
} from "./promo";

describe("promo codes", () => {
  const code = {
    startsAt: new Date("2027-03-01T00:00:00Z"),
    endsAt: new Date("2027-03-08T00:00:00Z"),
    active: true,
    totalUses: 2,
    onePerCustomer: true,
    audience: null,
  };
  const base = {
    code,
    now: new Date("2027-03-02T00:00:00Z"),
    email: "ani@kummie.test",
    usedTotal: 0,
    usedByCustomer: 0,
  };

  it("normalises codes", () => {
    expect(normalisePromoCode("  kpop-spring ")).toBe("KPOP-SPRING");
    expect(normalisePromoCode("a b")).toBeNull();
    expect(normalisePromoCode("ab")).toBeNull();
  });

  it("doubles the earned Kummies or the value of 100 Kummies", () => {
    expect(promoEffects(null)).toEqual({ earnMultiplier: 1, blockCents: 500, maxBlocks: null });
    expect(promoEffects("double_kummies")).toEqual({ earnMultiplier: 2, blockCents: 500, maxBlocks: null });
    expect(promoEffects("double_value")).toEqual({ earnMultiplier: 1, blockCents: 1000, maxBlocks: null });
    // A cap on the discount: whole €10 blocks only (€45 → 4 blocks); ignored for double Kummies.
    expect(promoEffects("double_value", 4500)).toEqual({ earnMultiplier: 1, blockCents: 1000, maxBlocks: 4 });
    expect(promoEffects("double_kummies", 4500).maxBlocks).toBeNull();
    expect(kummiesForDiscount(1000)).toBe(200);
    expect(kummiesForDiscount(1000, 1000)).toBe(100);
  });

  it("checks dates, stop, audience, one per customer and total uses", () => {
    expect(promoProblem(base)).toBeNull();
    expect(promoProblem({ ...base, email: null })).toBe("sign_in");
    expect(promoProblem({ ...base, code: { ...code, active: false } })).toBe("stopped");
    expect(promoProblem({ ...base, now: new Date("2027-02-28T00:00:00Z") })).toBe("not_started");
    expect(promoProblem({ ...base, now: new Date("2027-03-08T00:00:00Z") })).toBe("expired");
    expect(promoProblem({ ...base, code: { ...code, audience: ["bobi@kummie.test"] } })).toBe("not_for_you");
    expect(
      promoProblem({ ...base, email: "ANI@kummie.test", code: { ...code, audience: ["ani@kummie.test"] } }),
    ).toBeNull();
    expect(promoProblem({ ...base, usedByCustomer: 1 })).toBe("already_used");
    expect(promoProblem({ ...base, usedByCustomer: 1, code: { ...code, onePerCustomer: false } })).toBeNull();
    expect(promoProblem({ ...base, usedTotal: 2 })).toBe("used_up");
    expect(promoProblem({ ...base, usedTotal: 99, code: { ...code, totalUses: null } })).toBeNull();
  });

  it("is spent only when it changes the order", () => {
    expect(promoApplies("double_kummies", { earnedKummies: 0, blocks: 3 })).toBe(false);
    expect(promoApplies("double_kummies", { earnedKummies: 35, blocks: 0 })).toBe(true);
    expect(promoApplies("double_value", { earnedKummies: 35, blocks: 0 })).toBe(false);
    expect(promoApplies("double_value", { earnedKummies: 0, blocks: 1 })).toBe(true);
  });

  it("reads an audience list", () => {
    expect(parseAudience("a@b.bg, A@B.bg\nx@y.eu; nope")).toEqual(["a@b.bg", "x@y.eu"]);
  });
});
