import { describe, expect, it } from "vitest";
import { EMPTY_INSTALL_STATE, installReason, offlineKind, tabBarHiddenOn } from "./pwa";

describe("pages kept for reading offline (D-121)", () => {
  it("never include the cart, checkout, account, orders or personal links", () => {
    for (const path of [
      "/bg/cart",
      "/bg/checkout",
      "/ro/account",
      "/en/orders/0b0e7a0e-1111-4222-8333-444455556666",
      "/bg/signin",
      "/bg/signup",
      "/bg/forgot",
      "/bg/reset",
      "/bg/verify",
      "/bg/collect",
      "/bg/ask",
      "/bg/club/drop/AbC123def456",
      "/bg/club/tombola",
      "/bg/tombola/parent",
      "/api/anything",
      "/de/shop",
    ])
      expect(offlineKind(path), path).toBeNull();
  });

  it("are the public ones, without a query", () => {
    for (const path of [
      "/bg",
      "/ro/shop",
      "/en/shop/kum-binder",
      "/bg/magazine/quiz/abc-1",
      "/bg/legal/terms",
    ])
      expect(offlineKind(path), path).toBe("page");
    expect(offlineKind("/bg/shop", "?q=something")).toBeNull();
    expect(offlineKind("/_next/static/media/a.woff2")).toBe("asset");
    expect(offlineKind("/icons/icon-192.png")).toBe("asset");
  });
});

describe("invitation to install (MSG-011)", () => {
  const now = Date.UTC(2027, 0, 10);
  const context = { pathname: "/bg", now, installed: false, cookiesAnswered: true };
  const second = { ...EMPTY_INSTALL_STATE, visits: 2 };

  it("comes on the second visit and after the first order, once each", () => {
    expect(installReason({ ...EMPTY_INSTALL_STATE, visits: 1 }, context)).toBeNull();
    expect(installReason(second, context)).toBe("visit");
    expect(installReason({ ...second, shown: ["visit"] }, context)).toBeNull();
    expect(installReason({ ...second, shown: ["visit"], ordered: true }, context)).toBe("order");
    expect(installReason({ ...second, shown: ["visit", "order"], ordered: true }, context)).toBeNull();
  });

  it("waits after “Не сега”", () => {
    const snoozed = { ...second, shown: ["visit" as const], ordered: true, snoozedUntil: now + 1 };
    expect(installReason(snoozed, context)).toBeNull();
    expect(installReason(snoozed, { ...context, now: now + 1 })).toBe("order");
  });

  it("never comes on Teen, in the cart, at checkout, with the cookie banner or when installed", () => {
    for (const pathname of [
      "/bg/teen",
      "/ro/teen/article",
      "/en/cart",
      "/bg/checkout",
      "/bg/shop/kum-binder",
    ])
      expect(installReason(second, { ...context, pathname }), pathname).toBeNull();
    expect(installReason(second, { ...context, cookiesAnswered: false })).toBeNull();
    expect(installReason(second, { ...context, installed: true })).toBeNull();
  });
});

describe("bottom bar on the phone", () => {
  it("is hidden on a product, in the cart, at checkout and on Teen", () => {
    for (const path of ["/bg/shop/kum-binder", "/bg/cart", "/ro/checkout", "/en/teen", "/en/teen/a"])
      expect(tabBarHiddenOn(path), path).toBe(true);
    for (const path of ["/bg", "/bg/shop", "/bg/account", "/bg/orders/1", "/bg/magazine"])
      expect(tabBarHiddenOn(path), path).toBe(false);
  });
});
