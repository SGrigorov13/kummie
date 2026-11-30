/**
 * KUMMIE Club Drop (M3 part 4, D-080, D-081): twice a year, for about 72 hours, members with the
 * "Club drops" opt-in get a link that opens Exclusive Exchange without the €30 minimum and with
 * free delivery, plus a few limited items at a fixed promo price in Kummies — first come, first
 * served, no draw. Pure functions.
 */
import { KUMMIES_REDEEM_CENTS, KUMMIES_REDEEM_COST } from "./kummies";

/** A reservation in an unpaid order holds limited units this long (then they are free again). */
export const DROP_RESERVATION_MINUTES = 60;

export function dropOpen(drop: { startsAt: Date; endsAt: Date }, now: Date): boolean {
  return now.getTime() >= drop.startsAt.getTime() && now.getTime() < drop.endsAt.getTime();
}

/** Units of a limited item still free: never below zero, never invented (CLAUDE.md). */
export function dropRemaining(limit: number, taken: number): number {
  return Math.max(0, limit - Math.max(0, taken));
}

/** The euro value of a promo price in Kummies (100 = €5), for documents and the cart. */
export function kummiesValueCents(kummies: number): number {
  return Math.round((kummies * KUMMIES_REDEEM_CENTS) / KUMMIES_REDEEM_COST);
}
