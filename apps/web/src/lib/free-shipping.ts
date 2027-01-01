"use client";

import { freeShippingFromCents, formatMoneyShort, homeCountry, type ShippingCountry } from "@kummie/core";
import { useLocale, useT } from "@/lib/locale";
import { useCart } from "@/lib/shop";

/**
 * The free-delivery threshold for the country the customer ships to (D-093): the cart's country,
 * the site's home country until the cart is known. Returns the country's name and the amount, ready for copy.
 */
export function useFreeShipping(): { country: ShippingCountry; countryName: string; amount: string } {
  const t = useT();
  const locale = useLocale();
  const country = useCart().cart?.country ?? homeCountry(locale);
  return {
    country,
    countryName: t(`country.${country}`),
    amount: formatMoneyShort(freeShippingFromCents(country), locale),
  };
}
