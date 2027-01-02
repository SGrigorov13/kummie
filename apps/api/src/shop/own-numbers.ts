import type { OwnSeries } from "@kummie/core";
import { and, eq, isNotNull, max, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { documentSequences, orders, parcels, returns } from "../db/schema";
import type { Tx } from "./basics";

/**
 * Next number from the owner's range for orders, deliveries or return orders (D-134); null without a
 * range, and then the numbers go on as before. It continues past the end of the range on purpose:
 * the admin warns, and no customer is stopped.
 */
export async function nextOwnNumber(tx: Tx, series: OwnSeries): Promise<number | null> {
  const [row] = await tx
    .update(documentSequences)
    .set({ lastNumber: sql`${documentSequences.lastNumber} + 1` })
    .where(and(eq(documentSequences.series, series), isNotNull(documentSequences.firstNumber)))
    .returning({ number: documentSequences.lastNumber });
  return row?.number ?? null;
}

/** The highest number in use, from a range or from before it; null when there is none. */
export async function lastOwnNumber(db: Database | Tx, series: OwnSeries): Promise<number | null> {
  const [row] =
    series === "order"
      ? await db.select({ n: max(orders.seq) }).from(orders)
      : series === "return_order"
        ? await db.select({ n: max(returns.seq) }).from(returns)
        : await db.select({ n: max(parcels.number) }).from(parcels);
  return row?.n ?? null;
}
