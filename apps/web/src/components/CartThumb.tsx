import type { CartLine } from "@kummie/contracts";
import type { Locale } from "@kummie/core";
import { ProductShot } from "./ProductShot";

/** The small photo of a line in the cart and at checkout (or the KUMMIE placeholder). */
export function CartThumb({ line, locale }: { line: CartLine; locale: Locale }) {
  return (
    <div className="thumb" aria-hidden="true">
      <ProductShot product={line} locale={locale} sizes="72px" />
    </div>
  );
}
