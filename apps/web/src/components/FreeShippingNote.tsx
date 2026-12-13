"use client";

import { useT } from "@/lib/locale";
import { useFreeShipping } from "@/lib/free-shipping";

/** "Безплатна доставка до България при поръчка от 60 €." — the threshold of the cart's country (D-093). */
export function FreeShippingNote() {
  const t = useT();
  const { countryName, amount } = useFreeShipping();
  return <>{t("freeShip", { country: countryName, amount })}</>;
}
