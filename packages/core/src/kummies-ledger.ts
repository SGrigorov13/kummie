/**
 * The Kummies balance worked out from the append-only ledger (D-027, D-030, D-031, D-032, D-075).
 * Spending takes the soonest-expiring points; a refund gives the spent points back to the same lots
 * with their original expiry — or 30 more days if that has passed (D-075); taking points back starts
 * with the order's own lot. The balance never goes below zero. Pure function.
 */
import {
  addDays,
  businessDay,
  KUMMIES_REDEEM_CENTS,
  KUMMIES_REDEEM_COST,
  kummiesValidUntil,
  type KummiesLot,
} from "./kummies";

/** Days a returned point stays usable when its original expiry has passed meanwhile (D-075). */
export const KUMMIES_RESTORE_GRACE_DAYS = 30;

export type LedgerKind = "earn" | "spend" | "expire" | "revoke" | "adjust" | "restore" | "referral";

export type LedgerEntry = {
  id: string;
  kind: LedgerKind;
  /** Positive for earn / restore / adjust up; negative for spend / revoke / adjust down. */
  amount: number;
  orderId: string | null;
  earnedOn: string | null;
  validUntil: string | null;
  at: Date;
};

export type KummiesHistoryItem = {
  kind: LedgerKind;
  amount: number;
  orderId: string | null;
  /** Sofia day of the event (for "expire": the last valid day). */
  day: string;
  validUntil: string | null;
};

export type KummiesState = {
  balance: number;
  lots: KummiesLot[];
  nextExpiry: { count: number; validUntil: string } | null;
  /** Newest first, with the points that expired unused. */
  history: KummiesHistoryItem[];
};

/** Blocks of 100 the customer can use on goods worth `goodsCents` (no cap, D-075). */
export function maxKummiesBlocks(
  balance: number,
  goodsCents: number,
  /** Value of 100 Kummies on this order: €5, or €10 with a "Двойна стойност" code (D-085). */
  blockCents: number = KUMMIES_REDEEM_CENTS,
): number {
  return Math.max(
    0,
    Math.min(Math.floor(balance / KUMMIES_REDEEM_COST), Math.floor(goodsCents / blockCents)),
  );
}

/** Kummies matching a discount amount (100 Kummies = €5, so 1 Kummie = 5 cents). */
export function kummiesForCents(cents: number): number {
  return Math.round((cents * KUMMIES_REDEEM_COST) / KUMMIES_REDEEM_CENTS);
}

export function replayKummies(entries: readonly LedgerEntry[], today: string): KummiesState {
  const lots: KummiesLot[] = [];
  const ownLot = new Map<string, string>(); // orderId → its earn lot
  const used = new Map<string, { lotId: string; qty: number }[]>(); // spending orderId → portions
  const ordered = entries.toSorted((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));

  const take = (need: number, day: string, first?: string) => {
    const portions: { lotId: string; qty: number }[] = [];
    let left = need;
    const pick = (lot: KummiesLot) => {
      const qty = Math.min(lot.remaining, left);
      if (qty <= 0) return;
      lot.remaining -= qty;
      left -= qty;
      portions.push({ lotId: lot.id, qty });
    };
    const own = first ? lots.find((l) => l.id === first) : undefined;
    if (own && own.validUntil >= day) pick(own);
    for (const lot of lots
      .filter((l) => l.remaining > 0 && l.validUntil >= day && l.id !== own?.id)
      .toSorted((a, b) => a.validUntil.localeCompare(b.validUntil))) {
      if (left === 0) break;
      pick(lot);
    }
    return portions;
  };
  const addLot = (id: string, day: string, validUntil: string, amount: number) =>
    lots.push({ id, earnedOn: day, validUntil, amount, remaining: amount });

  for (const e of ordered) {
    const day = businessDay(e.at);
    if (e.kind === "earn" && e.amount > 0) {
      const earnedOn = e.earnedOn ?? day;
      addLot(e.id, earnedOn, e.validUntil ?? kummiesValidUntil(earnedOn), e.amount);
      if (e.orderId) ownLot.set(e.orderId, e.id);
    } else if ((e.kind === "adjust" || e.kind === "referral") && e.amount > 0) {
      addLot(e.id, day, e.validUntil ?? kummiesValidUntil(day), e.amount);
    } else if (e.kind === "spend" && e.amount < 0) {
      const portions = take(-e.amount, day);
      if (e.orderId) used.set(e.orderId, [...(used.get(e.orderId) ?? []), ...portions]);
    } else if (e.kind === "restore" && e.amount > 0) {
      let left = e.amount;
      const portions = e.orderId ? (used.get(e.orderId) ?? []) : [];
      for (const portion of portions.toReversed()) {
        if (left === 0) break;
        const qty = Math.min(portion.qty, left);
        const lot = lots.find((l) => l.id === portion.lotId);
        if (lot && lot.validUntil >= day) {
          lot.remaining += qty;
        } else {
          addLot(`${e.id}:${portion.lotId}`, day, addDays(day, KUMMIES_RESTORE_GRACE_DAYS), qty);
        }
        portion.qty -= qty;
        left -= qty;
      }
      if (left > 0) addLot(`${e.id}:rest`, day, addDays(day, KUMMIES_RESTORE_GRACE_DAYS), left);
    } else if ((e.kind === "revoke" || e.kind === "adjust" || e.kind === "referral") && e.amount < 0) {
      take(-e.amount, day, e.orderId ? ownLot.get(e.orderId) : undefined);
    }
  }

  const valid = lots.filter((l) => l.remaining > 0 && l.validUntil >= today);
  const balance = valid.reduce((s, l) => s + l.remaining, 0);
  const firstExpiry = valid.reduce<string | null>(
    (a, l) => (a === null || l.validUntil < a ? l.validUntil : a),
    null,
  );
  const nextExpiry =
    firstExpiry === null
      ? null
      : {
          count: valid.filter((l) => l.validUntil === firstExpiry).reduce((s, l) => s + l.remaining, 0),
          validUntil: firstExpiry,
        };
  const history: KummiesHistoryItem[] = [
    ...ordered.toReversed().map((e) => ({
      kind: e.kind,
      amount: e.amount,
      orderId: e.orderId,
      day: businessDay(e.at),
      validUntil: e.kind === "earn" ? (e.validUntil ?? null) : null,
    })),
    ...lots
      .filter((l) => l.remaining > 0 && l.validUntil < today)
      .map((l) => ({
        kind: "expire" as const,
        amount: -l.remaining,
        orderId: null,
        day: l.validUntil,
        validUntil: l.validUntil,
      })),
  ].toSorted((a, b) => b.day.localeCompare(a.day));
  return { balance, lots, nextExpiry, history };
}
