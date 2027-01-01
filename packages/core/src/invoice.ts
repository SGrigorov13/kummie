/**
 * Who an invoice is for (A14, MSG-010): a private person, a Bulgarian company (ЕИК) or a Romanian one
 * (CUI, and optionally "Nr. Reg. Com."). Which VAT applies does not depend on it (D-025).
 */
import type { Country } from "./types";

export type InvoiceCountry = "BG" | "RO";

/** The company fields follow the delivery country; everywhere but Romania they are the Bulgarian ones. */
export function invoiceCountryFor(delivery: Country): InvoiceCountry {
  return delivery === "RO" ? "RO" : "BG";
}

/** ЕИК: 9 digits, or 13 for a branch. Only the format is checked. */
export function isValidEik(value: string): boolean {
  return /^(\d{9}|\d{13})$/.test(value);
}

/** Bulgarian VAT number: BG and 9 or 10 digits. */
export function isValidBgVatNumber(value: string): boolean {
  return /^BG\d{9,10}$/.test(value);
}

/** Romanian VAT number (cod TVA): RO and the company's number. */
export function isValidRoVatNumber(value: string): boolean {
  return value.startsWith("RO") && isValidCui(value.slice(2));
}

/** "RO 14399840" → "14399840": the CUI is kept without the country prefix. */
export function normalizeCui(value: string): string {
  return value.replace(/\s/g, "").toUpperCase().replace(/^RO/, "");
}

const CUI_KEY = [7, 5, 3, 2, 1, 7, 5, 3, 2] as const;

/**
 * CUI: 2–10 digits, the last one a check digit. The digits before it are aligned to the right under
 * the key 753217532, multiplied and added; the sum × 10 modulo 11 is the check digit (10 counts as 0).
 */
export function isValidCui(value: string): boolean {
  if (!/^[1-9]\d{1,9}$/.test(value)) return false;
  const body = value.slice(0, -1).padStart(CUI_KEY.length, "0");
  const sum = CUI_KEY.reduce((total, weight, i) => total + weight * Number(body[i]), 0);
  return ((sum * 10) % 11) % 10 === Number(value.at(-1));
}
