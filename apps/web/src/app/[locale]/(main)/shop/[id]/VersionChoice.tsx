"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Price } from "@/components/Price";
import { useLocale } from "@/lib/locale";

export type Variant = { id: string; version: string; priceCents: number; available: boolean };

type Choice = { variants: Variant[]; variant: Variant | undefined; choose: (id: string) => void };
const ChoiceContext = createContext<Choice | null>(null);

/** One chosen version for the whole page, so the large price is always the price of what is bought. */
export function VersionChoice({ variants, children }: { variants: Variant[]; children: ReactNode }) {
  const [id, choose] = useState((variants.find((v) => v.available) ?? variants[0])?.id ?? "");
  return (
    <ChoiceContext.Provider value={{ variants, variant: variants.find((v) => v.id === id), choose }}>
      {children}
    </ChoiceContext.Provider>
  );
}

export function useVersionChoice(): Choice {
  const choice = useContext(ChoiceContext);
  if (!choice) throw new Error("useVersionChoice outside VersionChoice");
  return choice;
}

/** The large price: the chosen version's. */
export function ChosenPrice({ exchangeOnly }: { exchangeOnly: boolean }) {
  const locale = useLocale();
  const { variant } = useVersionChoice();
  return variant ? (
    <Price cents={variant.priceCents} locale={locale} large kummiesOnly={exchangeOnly} />
  ) : null;
}
