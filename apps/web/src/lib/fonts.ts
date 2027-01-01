import displayLatin from "@kummie/brand/fonts/archivo-black/archivo-black-latin-400-normal.woff2";
import displayCyrillic from "@kummie/brand/fonts/geologica/geologica-cyrillic-900-normal.woff2";
import textCyrillic from "@kummie/brand/fonts/manrope/manrope-cyrillic-400-normal.woff2";
import textLatin from "@kummie/brand/fonts/space-grotesk/space-grotesk-latin-400-normal.woff2";
import type { Locale } from "@kummie/core";

/** The headline and body fonts of a language, asked for with the page: the text does not jump (D8). */
export function firstFonts(locale: Locale): string[] {
  return locale === "bg" ? [displayCyrillic, textCyrillic, textLatin] : [displayLatin, textLatin];
}
