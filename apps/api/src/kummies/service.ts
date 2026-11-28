import {
  businessDay,
  kummiesRemindersDue,
  replayKummies,
  type KummiesState,
  type LedgerEntry,
} from "@kummie/core";
import { t } from "@kummie/i18n";
import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import type { Database } from "../db/client";
import { customers, kummiesLedger } from "../db/schema";
import { enqueue } from "../jobs/outbox";
import type { Tx } from "../shop/basics";

/** The customer's Kummies worked out from the ledger (balance, lots, next expiry, history). */
export async function kummiesState(
  db: Database | Tx,
  customerId: string,
  today = businessDay(new Date()),
): Promise<KummiesState> {
  const rows = await db
    .select()
    .from(kummiesLedger)
    .where(eq(kummiesLedger.customerId, customerId))
    .orderBy(asc(kummiesLedger.at));
  const entries: LedgerEntry[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    amount: r.amount,
    orderId: r.orderId,
    earnedOn: r.earnedOn,
    validUntil: r.validUntil,
    at: r.at,
  }));
  return replayKummies(entries, today);
}

/** Records the Kummies used on a paid order (one row per order). */
export async function spendForOrder(tx: Tx, customerId: string, orderId: string, kummies: number) {
  if (kummies <= 0) return;
  await tx
    .insert(kummiesLedger)
    .values({ customerId, orderId, kind: "spend", amount: -kummies })
    .onConflictDoNothing();
}

/**
 * Gives spent Kummies back after a refund (D-075): to the lots they came from with the original
 * expiry, or 30 more days when it passed — worked out by the replay. One row per refund (`ref`).
 */
export async function restoreForOrder(
  tx: Tx,
  customerId: string,
  orderId: string,
  kummies: number,
  ref: string,
) {
  if (kummies <= 0) return;
  await tx
    .insert(kummiesLedger)
    .values({ customerId, orderId, kind: "restore", amount: kummies, ref })
    .onConflictDoNothing();
}

/**
 * Daily (D-031): an e-mail 14, 3 and 1 day before Kummies expire, while unused points remain. A
 * service message of the Club (stated in the Club terms), so it goes without the marketing opt-in.
 */
export async function sendKummiesReminders(db: Database, webUrl: string, today = businessDay(new Date())) {
  // Only customers with points expiring within the next 14 days (or returned points, which carry
  // their own dates) can be due; the replay decides.
  const candidates = await db
    .selectDistinct({
      id: customers.id,
      email: customers.email,
      name: customers.name,
      locale: customers.locale,
    })
    .from(kummiesLedger)
    .innerJoin(customers, eq(customers.id, kummiesLedger.customerId))
    .where(
      and(
        isNull(customers.deletedAt),
        gte(kummiesLedger.at, new Date(Date.now() - 400 * 86_400_000)),
        lte(kummiesLedger.at, new Date()),
      ),
    );
  let sent = 0;
  for (const c of candidates) {
    const state = await kummiesState(db, c.id, today);
    for (const r of kummiesRemindersDue(state.lots, today)) {
      const key = `kummies-reminder:${c.id}:${r.validUntil}:${r.daysBefore}`;
      const site = `${webUrl.replace(/\/$/, "")}/${c.locale}`;
      await db.transaction((tx) =>
        enqueue(
          tx,
          "email",
          {
            to: c.email,
            subject: t(c.locale, "email.kummiesExpiry.subject", { count: r.count, days: r.daysBefore }),
            text: [
              t(c.locale, "email.kummiesExpiry.body", {
                name: c.name,
                count: r.count,
                date: r.validUntil,
                link: `${site}/account`,
              }),
              "",
              t(c.locale, "email.signoff", { site }),
            ].join("\n"),
            locale: c.locale,
            category: "transactional",
            idempotencyKey: key,
          },
          key,
        ),
      );
      sent += 1;
    }
  }
  return sent;
}
