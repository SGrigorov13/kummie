/**
 * Exclusive Exchange (M3 part 4, D-080): official merch KUMMIE does not normally sell, bought only
 * with Kummies. The owner enters a price in euro incl. VAT; it costs that value in whole Kummies,
 * rounded up (100 = €5, so €12 = 240). The rest of the order must be at least €30 incl. VAT after
 * all discounts (except during a Club Drop, D-081). Pure functions.
 */
import { KUMMIES_REDEEM_CENTS, KUMMIES_REDEEM_COST } from "./kummies";

/** Other goods in the order, after every discount, must reach this. */
export const EXCHANGE_MIN_OTHER_GOODS_CENTS = 3000;

/** Kummies for an exchange item of `priceCents` (whole Kummies, never less than its value). */
export function exchangeKummies(priceCents: number): number {
  if (!Number.isInteger(priceCents) || priceCents < 0) throw new Error(`Invalid price ${priceCents}`);
  return Math.ceil((priceCents * KUMMIES_REDEEM_COST) / KUMMIES_REDEEM_CENTS);
}

export type ExchangeProblem = "sign_in" | "balance" | "min_order" | null;

/** Why an order with exchange items cannot go ahead yet, or null when it can. */
export function exchangeProblem(input: {
  exchangeKummies: number;
  signedIn: boolean;
  /** Usable Kummies (before this order). */
  balance: number;
  /** Kummies also used as a discount on the other goods. */
  discountKummies: number;
  /** Other goods incl. VAT after every discount. */
  otherGoodsAfterDiscountCents: number;
  /** A Club Drop is open for this cart: no minimum (D-081). */
  inClubDrop?: boolean;
}): ExchangeProblem {
  if (input.exchangeKummies <= 0) return null;
  if (!input.signedIn) return "sign_in";
  if (input.balance < input.exchangeKummies + input.discountKummies) return "balance";
  if (!input.inClubDrop && input.otherGoodsAfterDiscountCents < EXCHANGE_MIN_OTHER_GOODS_CENTS)
    return "min_order";
  return null;
}
