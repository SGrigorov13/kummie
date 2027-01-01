import { describe, expect, it } from "vitest";
import { sourcingBadges, stateBadges } from "./badges";
import { formatDeliveryWindow } from "./delivery";
import { formatMoney, formatMoneyShort } from "./money";
import { CATEGORIES } from "./taxonomy";
import { contentLocale, isLocale, localized } from "./types";

describe("Romanian (D-115, D-120)", () => {
  it("is a site language; editorial content falls back to English", () => {
    expect(isLocale("ro")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect([contentLocale("bg"), contentLocale("en"), contentLocale("ro")]).toEqual(["bg", "en", "en"]);
  });

  it("says which language a staff text is really in", () => {
    const text = { bg: "Папка", en: "Binder" };
    expect(localized(text, "bg")).toEqual({ text: "Папка", lang: "bg" });
    expect(localized(text, "ro")).toEqual({ text: "Binder", lang: "en" });
    expect(localized({ ...text, ro: "  " }, "ro")).toEqual({ text: "Binder", lang: "en" });
    expect(localized({ ...text, ro: "Biblioraft" }, "ro")).toEqual({ text: "Biblioraft", lang: "ro" });
    // The Romanian text never leaks into the other languages.
    expect(localized({ ...text, ro: "Biblioraft" }, "en")).toEqual({ text: "Binder", lang: "en" });
  });

  it("formats money and dates the Romanian way, with the € sign", () => {
    expect(formatMoney(2200, "ro").replace(/\s/g, " ")).toBe("22,00 €");
    expect(formatMoneyShort(6000, "ro").replace(/\s/g, " ")).toBe("60 €");
    expect(formatDeliveryWindow({ from: "2026-12-03", to: "2026-12-09" }, "ro")).toBe("3–9 decembrie");
  });

  it("has a Romanian name for every badge, category and subcategory", () => {
    for (const badge of [...sourcingBadges, ...stateBadges]) expect(badge.ro.trim(), badge.id).not.toBe("");
    for (const category of CATEGORIES)
      for (const item of [category, ...category.subcategories]) {
        expect(item.ro.trim(), item.id).not.toBe("");
        // Comma-below letters (ș, ț), never the old cedilla ones.
        expect(item.ro, item.id).not.toMatch(/[şţŞŢ]/);
      }
  });
});
