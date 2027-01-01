import { describe, expect, it } from "vitest";
import { needsOpenShop } from "./visibility";

describe("hidden shop (D-103)", () => {
  it("closes cart, checkout, payment and club drops", () => {
    for (const url of ["/cart", "/cart/lines", "/cart/promo/remove", "/checkout", "/orders/:id/pay"])
      expect(needsOpenShop(url)).toBe(true);
    expect(needsOpenShop("/club-drops/:token")).toBe(true);
    expect(needsOpenShop("/club-drops/:token/enter")).toBe(true);
  });

  it("keeps everything a customer needs for an order already placed", () => {
    for (const url of [
      "/account/orders",
      "/orders/:id",
      "/orders/:id/cancel",
      "/orders/:id/invoice",
      "/orders/:id/returns",
      "/orders/:id/complaints",
    ])
      expect(needsOpenShop(url)).toBe(false);
  });
});
