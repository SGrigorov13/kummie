/**
 * Promo codes for Club campaigns (M3 part 4, D-080, D-085). Two kinds, decided per campaign:
 * - "Двойни Kummies" (double_kummies): the order earns twice the Kummies;
 * - "Двойна стойност" (double_value): on that order every 100 Kummies used are worth €10, not €5.
 * Members only; one code per cart; a use counts when the order is placed and comes back if the
 * order is cancelled, refunded or left unpaid. Pure functions.
 */
import { KUMMIES_REDEEM_CENTS, KUMMIES_REDEEM_COST } from "./kummies";

export const PROMO_KINDS = ["double_kummies", "double_value"] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];

/** An unpaid order holds its use this long (then it is free again). */
export const PROMO_RESERVATION_MINUTES = 60;

const CODE = /^[A-Z0-9-]{3,32}$/;

/** "  kpop-spring " → "KPOP-SPRING"; null when it cannot be a code. */
export function normalisePromoCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

/**
 * What a code changes on an order (no code: the normal rules). A "Двойна стойност" code may have a
 * cap on its discount per order (D-086, decided per campaign): then at most that many €10 blocks
 * can be used on the order (€45 cap → 4 blocks = €40).
 */
export function promoEffects(
  kind: PromoKind | null,
  maxDiscountCents: number | null = null,
): { earnMultiplier: number; blockCents: number; maxBlocks: number | null } {
  const blockCents = kind === "double_value" ? KUMMIES_REDEEM_CENTS * 2 : KUMMIES_REDEEM_CENTS;
  return {
    earnMultiplier: kind === "double_kummies" ? 2 : 1,
    blockCents,
    maxBlocks:
      kind === "double_value" && maxDiscountCents !== null ? Math.floor(maxDiscountCents / blockCents) : null,
  };
}

export type PromoProblem =
  "not_started" | "expired" | "stopped" | "used_up" | "already_used" | "not_for_you" | "sign_in";

/** Why a code cannot be used by this member now (null: it can). */
export function promoProblem(input: {
  code: {
    startsAt: Date;
    endsAt: Date;
    active: boolean;
    totalUses: number | null;
    onePerCustomer: boolean;
    audience: readonly string[] | null;
  };
  now: Date;
  email: string | null;
  usedTotal: number;
  usedByCustomer: number;
}): PromoProblem | null {
  const { code, now } = input;
  if (!input.email) return "sign_in";
  if (!code.active) return "stopped";
  if (now.getTime() < code.startsAt.getTime()) return "not_started";
  if (now.getTime() >= code.endsAt.getTime()) return "expired";
  if (code.audience && !code.audience.includes(input.email.trim().toLowerCase())) return "not_for_you";
  if (code.onePerCustomer && input.usedByCustomer > 0) return "already_used";
  if (code.totalUses !== null && input.usedTotal >= code.totalUses) return "used_up";
  return null;
}

/**
 * Does the code change anything on this order? Double Kummies needs Kummies earned; double value
 * needs Kummies used. If not, the code is not spent on the order.
 */
export function promoApplies(kind: PromoKind, order: { earnedKummies: number; blocks: number }): boolean {
  return kind === "double_kummies" ? order.earnedKummies > 0 : order.blocks > 0;
}

/** Kummies matching a discount amount at the order's block value (normally 1 Kummie = 5 cents). */
export function kummiesForDiscount(cents: number, blockCents: number = KUMMIES_REDEEM_CENTS): number {
  return Math.round((cents * KUMMIES_REDEEM_COST) / blockCents);
}

/** "a@b.bg, C@D.bg\nx@y.eu" → ["a@b.bg", "c@d.bg", "x@y.eu"] (lower case, no duplicates). */
export function parseAudience(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes("@")),
    ),
  ];
}
