import { describe, expect, it } from "vitest";
import { exchangeKummies, exchangeProblem } from "./exchange";

const ok = {
  exchangeKummies: 240,
  signedIn: true,
  balance: 300,
  discountKummies: 0,
  otherGoodsAfterDiscountCents: 3000,
};

describe("Exclusive Exchange", () => {
  it("costs the euro price in whole Kummies, rounded up (D-080)", () => {
    expect(exchangeKummies(1200)).toBe(240);
    expect(exchangeKummies(1201)).toBe(241);
    expect(exchangeKummies(999)).toBe(200);
  });

  it("needs an account, enough Kummies and €30 of other goods after discounts", () => {
    expect(exchangeProblem(ok)).toBeNull();
    expect(exchangeProblem({ ...ok, signedIn: false })).toBe("sign_in");
    expect(exchangeProblem({ ...ok, balance: 239 })).toBe("balance");
    expect(exchangeProblem({ ...ok, discountKummies: 100 })).toBe("balance"); // 240 + 100 > 300
    expect(exchangeProblem({ ...ok, otherGoodsAfterDiscountCents: 2999 })).toBe("min_order");
    expect(exchangeProblem({ ...ok, otherGoodsAfterDiscountCents: 0, inClubDrop: true })).toBeNull();
    expect(exchangeProblem({ ...ok, exchangeKummies: 0, signedIn: false })).toBeNull();
  });
});
