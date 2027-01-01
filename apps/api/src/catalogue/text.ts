import type { Localized } from "@kummie/contracts";

/** Staff text from separate columns; an empty Romanian column is left out (English is shown, D-115). */
export function staffText(bg: string | null, en: string | null, ro?: string | null): Localized {
  return { bg: bg ?? "", en: en ?? "", ...(ro?.trim() ? { ro } : {}) };
}
