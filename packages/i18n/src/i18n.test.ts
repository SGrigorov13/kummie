import { describe, expect, it } from "vitest";
import { format, messages, ro, t, type MessageKey } from "./index";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).toSorted();

describe("i18n", () => {
  it("has the same keys in bg and en, all non-empty", () => {
    const bgKeys = Object.keys(messages.bg).toSorted();
    expect(Object.keys(messages.en).toSorted()).toEqual(bgKeys);
    for (const locale of ["bg", "en"] as const) {
      for (const [key, value] of Object.entries(messages[locale])) {
        expect(value.trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });

  it("has every customer text in Romanian; only the D-115 exceptions fall back to English", () => {
    const fallback = (key: string) =>
      (/^(admin|dev|mobile|article|poll|quiz)\./.test(key) && key !== "article.related") ||
      ["magazineLead", "teenNote", "langSwitch"].includes(key);
    const expected = Object.keys(messages.bg).filter((key) => !fallback(key));
    expect(Object.keys(ro).toSorted()).toEqual(expected.toSorted());
    for (const [key, value] of Object.entries(ro)) {
      expect(value.trim(), key).not.toBe("");
      // Comma-below letters (ș, ț), never the old cedilla ones; no Cyrillic left behind.
      expect(value, key).not.toMatch(/[şţŞŢ]|\p{Script=Cyrillic}/u);
      expect(placeholders(value), key).toEqual(placeholders(messages.bg[key as MessageKey]));
    }
    expect(messages.ro["admin.save"]).toBe(messages.en["admin.save"]);
  });

  it("uses the same placeholders in both languages", () => {
    for (const key of Object.keys(messages.bg) as (keyof typeof messages.bg)[]) {
      expect(placeholders(messages.en[key]), key).toEqual(placeholders(messages.bg[key]));
    }
  });

  it("formats placeholders", () => {
    expect(t("en", "vatLine", { rate: 20 })).toBe("incl. VAT 20%");
    expect(t("bg", "stepOf", { n: 3 })).toBe("Стъпка 3 от 7");
    expect(format("{a} {b}", { a: 1 })).toBe("1 {b}");
  });

  it("keeps the promo bar in line with the delivery and Kummies rules (D-112, D-093, D-027)", () => {
    for (const locale of ["bg", "en", "ro"] as const) {
      const m = messages[locale];
      expect(m["promo.bar.chingu"]).toBe("YOUR K-POP CHINGU");
      // The free-delivery amount is never typed in: it is the threshold of the customer's country.
      expect(m["promo.bar.delivery"]).not.toMatch(/79[.,]99|80|60/);
      expect(m["promo.bar.delivery"]).toMatch(/\{country\}/);
      expect(m["promo.bar.delivery"]).toMatch(/\{amount\}/);
      expect(m["promo.bar.kummies"]).toMatch(/30/);
      // The brand star separates the segments, never a typed "*".
      for (const key of [
        "promo.bar.chingu",
        "promo.bar.delivery",
        "promo.bar.kummies",
        "promo.bar.clubFree",
        "promo.bar.allInOne",
      ] as const) {
        expect(m[key], `${locale}.${key}`).not.toMatch(/[*★]/);
      }
    }
    expect(t("bg", "promo.bar.delivery", { country: "РУМЪНИЯ", amount: "60 €" })).toBe(
      "БЕЗПЛАТНА ДОСТАВКА ДО РУМЪНИЯ ОТ 60 €",
    );
    expect(t("en", "promo.bar.delivery", { country: "GREECE", amount: "€80" })).toBe(
      "FREE DELIVERY TO GREECE FROM €80",
    );
  });
});

describe("Kummies expiry reminders (D-031)", () => {
  it("keep push copy under 60 characters with a 4-digit count", () => {
    for (const locale of ["bg", "en", "ro"] as const) {
      for (const key of ["kummies.reminder14", "kummies.reminder3", "kummies.reminder1"] as const) {
        expect(t(locale, key, { count: 1000 }).length, `${locale}.${key}`).toBeLessThanOrEqual(60);
      }
    }
  });
});
