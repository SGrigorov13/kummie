import { bg } from "./bg";
import { en } from "./en";
import { ro } from "./ro";
import type { Locale, MessageKey, Messages } from "./types";

export type { Locale, MessageKey, Messages, RoFallbackKey, RoMessages } from "./types";
export { ro };

/** Bulgarian is the default locale; English is second, Romanian third (D-115). */
export const DEFAULT_LOCALE: Locale = "bg";
export const LOCALES: readonly Locale[] = ["bg", "en", "ro"];

/** Romanian takes the keys outside its launch scope (`RoFallbackKey`) from English. */
export const messages: Readonly<Record<Locale, Messages>> = { bg, en, ro: { ...en, ...ro } };

/** Fills `{name}` placeholders. Unknown placeholders are left as they are. */
export function format(template: string, values: Readonly<Record<string, string | number>> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** Translates a key, optionally filling placeholders. */
export function t(
  locale: Locale,
  key: MessageKey,
  values?: Readonly<Record<string, string | number>>,
): string {
  const message = messages[locale][key];
  return values ? format(message, values) : message;
}

/** A translator bound to one locale. */
export function translator(locale: Locale) {
  return (key: MessageKey, values?: Readonly<Record<string, string | number>>) => t(locale, key, values);
}

export type Translate = ReturnType<typeof translator>;

/** "България и Румъния": the countries' names as one phrase, for copy that follows the open markets. */
export function countryNames(locale: Locale, countries: readonly ("BG" | "RO" | "GR" | "PL")[]): string {
  const names = countries.map((c) => t(locale, `country.${c}`));
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} ${t(locale, "and")} ${last}` : last;
}
