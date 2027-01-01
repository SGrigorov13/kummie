"use client";

import type { Localized, ProductDetail } from "@kummie/contracts";
import { formatDeliveryWindow } from "@kummie/core";
import { useFreeShipping } from "@/lib/free-shipping";
import { useLocale, useT } from "@/lib/locale";
import { StaffText } from "./StaffText";

/**
 * A pre-order: the day it comes out (when it is announced) and when it arrives in the country the
 * customer ships to. Without a calculated window the product's own text says it — never a guess.
 */
export function PreOrderNote({
  releaseDate,
  windows,
  estimate,
}: {
  releaseDate: string | null;
  windows: ProductDetail["deliveryWindows"];
  estimate: Localized;
}) {
  const t = useT();
  const locale = useLocale();
  const { country, countryName } = useFreeShipping();
  const window = windows[country];
  return (
    <div className="notice preorder">
      <strong>{t("product.preOrder")}</strong>
      {releaseDate ? (
        <span>
          {t("product.releases", {
            date: formatDeliveryWindow({ from: releaseDate, to: releaseDate }, locale),
          })}
        </span>
      ) : null}
      <span>
        {window ? (
          t("delivery.expectedTo", { country: countryName, window: formatDeliveryWindow(window, locale) })
        ) : (
          <>
            {t("delivery.expected")}: <StaffText value={estimate} locale={locale} />
          </>
        )}
      </span>
    </div>
  );
}
