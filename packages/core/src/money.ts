import { INTL_LOCALE, type Locale } from "./types";
import { assertCents } from "./vat";

/**
 * Bulgaria's mandatory lev/euro dual display ended on 8 Aug 2026 (D-004).
 * BGN is available behind this flag only.
 */
export const SHOW_BGN = false;

/** Fixed lev peg. */
export const BGN_PER_EUR = 1.95583;

/** In Romanian `Intl` writes "22,00 EUR" unless the narrow symbol is asked for. */
const currencyDisplay = (locale: Locale) => (locale === "ro" ? "narrowSymbol" : "symbol");

/** Formats integer euro cents as EUR, e.g. 2200 → "22,00 €" (bg, ro) / "€22.00" (en). */
export function formatMoney(cents: number, locale: Locale): string {
  assertCents(cents);
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency: "EUR",
    currencyDisplay: currencyDisplay(locale),
  }).format(cents / 100);
}

/**
 * Like `formatMoney`, without the cents when the amount is whole euros: 6000 → "60 €" (bg) /
 * "€60" (en); 6050 → "60,50 €". For thresholds in short copy (promo bar, D-093).
 */
export function formatMoneyShort(cents: number, locale: Locale): string {
  assertCents(cents);
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency: "EUR",
    currencyDisplay: currencyDisplay(locale),
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

/** Reference BGN amount for integer euro cents. Show only when `SHOW_BGN` is on. */
export function formatBgn(cents: number, locale: Locale): string {
  assertCents(cents);
  const stotinki = Math.round(cents * BGN_PER_EUR);
  return new Intl.NumberFormat(INTL_LOCALE[locale], { style: "currency", currency: "BGN" }).format(
    stotinki / 100,
  );
}

/** Parses a typed euro amount ("40", "12,50", "12.5") into cents. */
export function parseEuroToCents(input: string): number | undefined {
  const normalised = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return undefined;
  const [whole = "0", fraction = ""] = normalised.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
