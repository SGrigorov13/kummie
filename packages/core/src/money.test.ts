import { describe, expect, it } from "vitest";
import {
  FREE_SHIPPING_FROM_CENTS,
  SHIPPING_FEE_CENTS,
  freeShippingFromCents,
  missingForFreeShippingCents,
  quoteCart,
  shippingCents,
} from "./cart";
import { formatBgn, formatMoney, formatMoneyShort, parseEuroToCents, SHOW_BGN } from "./money";
import { netOfVatCents, vatIncludedCents, vatRate } from "./vat";

const NOV_2026 = new Date("2026-11-16T12:00:00Z");

describe("VAT per destination country", () => {
  it("uses the standard rate of each country (checked against EU TEDB on 2026-11-16)", () => {
    expect(vatRate("BG", NOV_2026)).toBe(0.2);
    expect(vatRate("RO", NOV_2026)).toBe(0.21);
    expect(vatRate("GR", NOV_2026)).toBe(0.24);
    expect(vatRate("PL", NOV_2026)).toBe(0.23);
  });

  it("picks the rate valid on the given date", () => {
    expect(vatRate("RO", new Date("2025-07-31T12:00:00Z"))).toBe(0.19);
    expect(vatRate("RO", new Date("2025-08-01T00:00:00Z"))).toBe(0.21);
  });

  it("throws before any rate exists", () => {
    expect(() => vatRate("BG", new Date("1990-01-01T00:00:00Z"))).toThrow();
  });
});

describe("one consumer price everywhere (D-025)", () => {
  it("extracts the VAT contained in a price, per country", () => {
    // €18.00 on the shelf in every country.
    expect(vatIncludedCents(1800, 0.2)).toBe(300); // BG: 15.00 + 3.00
    expect(vatIncludedCents(1800, 0.21)).toBe(312); // RO: 14.88 + 3.12
    expect(vatIncludedCents(1800, 0.24)).toBe(348); // GR: 14.52 + 3.48
    expect(netOfVatCents(1800, 0.24)).toBe(1452);
  });

  it("charges the same total in BG, RO and GR; only VAT and net differ", () => {
    const lines = [{ priceCents: 2200, qty: 2 }];
    const bg = quoteCart(lines, "BG", 0, NOV_2026);
    const ro = quoteCart(lines, "RO", 0, NOV_2026);
    const gr = quoteCart(lines, "GR", 0, NOV_2026);
    expect(bg.totalCents).toBe(4400 + 490);
    expect(ro.totalCents).toBe(bg.totalCents);
    expect(gr.totalCents).toBe(bg.totalCents);
    expect(bg.vatCents).toBe(815); // 4890 / 1.20 = 4075 net
    expect(ro.vatCents).toBe(849); // 4890 / 1.21 = 4041 net
    expect(gr.vatCents).toBe(946); // 4890 / 1.24 = 3944 net
    expect(gr.netCents).toBeLessThan(bg.netCents);
    for (const quote of [bg, ro, gr]) expect(quote.netCents + quote.vatCents).toBe(quote.totalCents);
  });

  it("makes the goods line exactly the sum of the shown prices", () => {
    const quote = quoteCart(
      [
        { priceCents: 2200, qty: 3 },
        { priceCents: 750, qty: 1 },
      ],
      "RO",
      0,
      NOV_2026,
    );
    expect(quote.goodsCents).toBe(3 * 2200 + 750);
  });

  it("rounds the VAT half-up to whole cents", () => {
    expect(vatIncludedCents(1, 0.2)).toBe(0); // net 0.83 → 1 cent net
    expect(vatIncludedCents(6, 0.2)).toBe(1); // net 5
    expect(vatIncludedCents(100, 0.21)).toBe(17); // net 82.64 → 83
  });

  it("rejects non-integer money", () => {
    expect(() => vatIncludedCents(18.5, 0.2)).toThrow();
    expect(() => quoteCart([{ priceCents: 9.99, qty: 1 }], "BG")).toThrow();
    expect(() => formatMoney(1.5, "en")).toThrow();
  });
});

describe("free delivery by destination country (D-093)", () => {
  it("is free from €60.00 to Bulgaria and Romania and from €80.00 to the other countries", () => {
    expect(FREE_SHIPPING_FROM_CENTS).toEqual({ BG: 6000, RO: 6000, GR: 8000, PL: 8000 });
    expect(freeShippingFromCents("BG")).toBe(6000);
    expect(freeShippingFromCents("PL")).toBe(8000);
    for (const country of ["BG", "RO"] as const) {
      expect(shippingCents(5999, country)).toBe(SHIPPING_FEE_CENTS);
      expect(shippingCents(6000, country)).toBe(0);
    }
    for (const country of ["GR", "PL"] as const) {
      expect(shippingCents(6000, country)).toBe(SHIPPING_FEE_CENTS);
      expect(shippingCents(7999, country)).toBe(SHIPPING_FEE_CENTS);
      expect(shippingCents(8000, country)).toBe(0);
    }
    expect(shippingCents(0, "BG")).toBe(0);
  });

  it("applies the country's threshold to the goods after the Kummies discount, never counting delivery", () => {
    // €65 of goods − €5 (100 Kummies) = €60 → free to Romania.
    const ro = quoteCart([{ priceCents: 6500, qty: 1 }], "RO", 500, NOV_2026);
    expect(ro).toMatchObject({ shippingCents: 0, totalCents: 6000, freeShippingFromCents: 6000 });
    // €65 − €10 = €55 → delivery is paid.
    expect(quoteCart([{ priceCents: 6500, qty: 1 }], "RO", 1000, NOV_2026).shippingCents).toBe(490);
    // €59.99 + €4.90 delivery is still below the threshold: delivery does not count.
    expect(quoteCart([{ priceCents: 5999, qty: 1 }], "BG", 0, NOV_2026).shippingCents).toBe(490);
    // The same €70 cart: free to Bulgaria, paid to Greece.
    expect(quoteCart([{ priceCents: 7000, qty: 1 }], "BG", 0, NOV_2026).shippingCents).toBe(0);
    const gr = quoteCart([{ priceCents: 7000, qty: 1 }], "GR", 0, NOV_2026);
    expect(gr).toMatchObject({ shippingCents: 490, freeShippingFromCents: 8000 });
  });

  it("follows the destination, not the VAT country, before OSS", () => {
    const quote = quoteCart([{ priceCents: 7000, qty: 1 }], "GR", 0, NOV_2026, { vatCountry: "BG" });
    expect(quote.shippingCents).toBe(490);
  });

  it("says how much is missing for free delivery", () => {
    expect(missingForFreeShippingCents(4500, "BG")).toBe(1500);
    expect(missingForFreeShippingCents(6000, "RO")).toBe(0);
    expect(missingForFreeShippingCents(7000, "GR")).toBe(1000);
    expect(missingForFreeShippingCents(9000, "PL")).toBe(0);
  });
});

describe("formatMoneyShort", () => {
  it("drops the cents of whole euros only", () => {
    expect(formatMoneyShort(6000, "bg")).toBe("60\u00a0€");
    expect(formatMoneyShort(6000, "en")).toBe("€60");
    expect(formatMoneyShort(6050, "en")).toBe("€60.50");
  });
});

describe("empty cart", () => {
  it("ships nothing", () => {
    const quote = quoteCart([], "BG", 0, NOV_2026);
    expect(quote.shippingCents).toBe(0);
    expect(quote.totalCents).toBe(0);
  });
});

describe("store credit", () => {
  it("is subtracted from the total and lowers the VAT", () => {
    const quote = quoteCart([{ priceCents: 3000, qty: 1 }], "BG", 500, NOV_2026);
    expect(quote.totalCents).toBe(3000 + 490 - 500);
    expect(quote.vatCents).toBe(vatIncludedCents(2990, 0.2));
  });

  it("covers the goods at most, never the delivery (D-075)", () => {
    const quote = quoteCart([{ priceCents: 500, qty: 1 }], "BG", 5000, NOV_2026);
    expect(quote.creditCents).toBe(500);
    expect(quote.shippingCents).toBe(490);
    expect(quote.totalCents).toBe(490);
  });

  it("ignores negative credit", () => {
    expect(quoteCart([{ priceCents: 1000, qty: 1 }], "BG", -300, NOV_2026).creditCents).toBe(0);
  });
});

describe("formatting", () => {
  it("formats cents as EUR per locale", () => {
    expect(formatMoney(2200, "en")).toBe("€22.00");
    expect(formatMoney(2200, "bg").replace(/\s/g, " ")).toBe("22,00 €");
  });

  it("keeps BGN behind a flag that is off", () => {
    expect(SHOW_BGN).toBe(false);
    expect(formatBgn(1000, "en")).toContain("19.56");
  });

  it("parses typed euro amounts into cents", () => {
    expect(parseEuroToCents("40")).toBe(4000);
    expect(parseEuroToCents("12,5")).toBe(1250);
    expect(parseEuroToCents("12.05")).toBe(1205);
    expect(parseEuroToCents("abc")).toBeUndefined();
  });
});
