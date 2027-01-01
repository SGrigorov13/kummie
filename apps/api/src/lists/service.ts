import type { CustomerLists } from "@kummie/contracts";
import { t } from "@kummie/i18n";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { supplierAvailable } from "../catalogue/availability";
import type { Database } from "../db/client";
import { consents, customerLists, customers, products, variants } from "../db/schema";
import { enqueue } from "../jobs/outbox";
import { isShopHidden } from "../shop/visibility";

export type ListKind = "wishlist" | "owned" | "follow";

/** At most this many items per list. */
export const MAX_LIST_ITEMS = 500;

/** Published products that can be bought now (any active version a supplier has, D-063). */
async function availableSlugs(db: Database, slugs: readonly string[]): Promise<Set<string>> {
  if (slugs.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ slug: products.slug })
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .where(
      and(
        inArray(products.slug, [...slugs]),
        eq(products.status, "published"),
        eq(variants.active, true),
        supplierAvailable(),
      ),
    );
  return new Set(rows.map((r) => r.slug));
}

export async function getLists(db: Database, customerId: string): Promise<CustomerLists> {
  const rows = await db
    .select({ kind: customerLists.kind, itemId: customerLists.itemId })
    .from(customerLists)
    .where(eq(customerLists.customerId, customerId))
    .orderBy(asc(customerLists.createdAt));
  const of = (kind: ListKind) => rows.filter((r) => r.kind === kind).map((r) => r.itemId);
  return { wishlist: of("wishlist"), owned: of("owned"), follows: of("follow") };
}

/** Adds items (ignoring ones already there), up to the per-list limit. */
export async function addToList(db: Database, customerId: string, kind: ListKind, items: readonly string[]) {
  if (items.length === 0) return;
  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(customerLists)
    .where(and(eq(customerLists.customerId, customerId), eq(customerLists.kind, kind)));
  const room = Math.max(0, MAX_LIST_ITEMS - count);
  const unique = [...new Set(items)].slice(0, room);
  if (unique.length === 0) return;
  // A wished product remembers whether it can be bought now, for the "back in stock" e-mail.
  const available = kind === "wishlist" ? await availableSlugs(db, unique) : new Set<string>();
  await db
    .insert(customerLists)
    .values(
      unique.map((itemId) => ({
        customerId,
        kind,
        itemId,
        lastAvailable: kind === "wishlist" ? available.has(itemId) : null,
      })),
    )
    .onConflictDoNothing();
}

export async function removeFromList(db: Database, customerId: string, kind: ListKind, itemId: string) {
  await db
    .delete(customerLists)
    .where(
      and(
        eq(customerLists.customerId, customerId),
        eq(customerLists.kind, kind),
        eq(customerLists.itemId, itemId),
      ),
    );
}

/** On sign-in the browser's lists join the account's (nothing is lost, nothing doubled). */
export async function mergeLists(db: Database, customerId: string, lists: CustomerLists) {
  await addToList(db, customerId, "wishlist", lists.wishlist);
  await addToList(db, customerId, "owned", lists.owned);
  await addToList(db, customerId, "follow", lists.follows);
  return getLists(db, customerId);
}

/** Quiet hours for notifications (CLAUDE.md): nothing is sent 22:00–08:00 Sofia time. */
function quietNow(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hourCycle: "h23" }).format(
      now,
    ),
  );
  return hour >= 22 || hour < 8;
}

/**
 * "Отново в наличност" (D-077): a wished product that could not be bought and now can is e-mailed
 * once to customers who switched on the restocks notification. Runs with every tick; in quiet hours
 * it waits (nothing is marked, so the e-mail goes out at 08:00).
 */
export async function sendRestockAlerts(db: Database, webUrl: string, now = new Date()): Promise<number> {
  // The e-mail links to a product page, so it waits while the shop is hidden (D-103).
  if (quietNow(now) || (await isShopHidden(db))) return 0;
  const rows = await db
    .select({
      id: customerLists.id,
      customerId: customerLists.customerId,
      slug: customerLists.itemId,
      lastAvailable: customerLists.lastAvailable,
      email: customers.email,
      name: customers.name,
      locale: customers.locale,
    })
    .from(customerLists)
    .innerJoin(customers, eq(customers.id, customerLists.customerId))
    .where(and(eq(customerLists.kind, "wishlist"), isNull(customers.deletedAt)));
  if (rows.length === 0) return 0;
  const available = await availableSlugs(db, [...new Set(rows.map((r) => r.slug))]);
  const titles = await db
    .select({ slug: products.slug, title: products.title })
    .from(products)
    .where(inArray(products.slug, [...available]));
  let sent = 0;
  for (const row of rows) {
    const isAvailable = available.has(row.slug);
    if (row.lastAvailable === isAvailable) continue;
    await db.transaction(async (tx) => {
      await tx.update(customerLists).set({ lastAvailable: isAvailable }).where(eq(customerLists.id, row.id));
      if (!isAvailable || row.lastAvailable !== false) return;
      // Only with the "restocks" opt-in (the latest choice counts).
      const [consent] = await tx
        .select({ granted: consents.granted })
        .from(consents)
        .where(and(eq(consents.customerId, row.customerId), eq(consents.kind, "notify_restocks")))
        .orderBy(desc(consents.at))
        .limit(1);
      if (!consent?.granted) return;
      const title = titles.find((p) => p.slug === row.slug)?.title ?? row.slug;
      const site = `${webUrl.replace(/\/$/, "")}/${row.locale}`;
      const key = `restock:${row.id}:${now.toISOString().slice(0, 10)}`;
      await enqueue(
        tx,
        "email",
        {
          to: row.email,
          subject: t(row.locale, "email.restock.subject", { title }),
          text: [
            t(row.locale, "email.restock.body", { name: row.name, title, link: `${site}/shop/${row.slug}` }),
            "",
            t(row.locale, "email.signoff", { site }),
          ].join("\n"),
          locale: row.locale,
          category: "marketing",
          idempotencyKey: key,
        },
        key,
      );
      sent += 1;
    });
  }
  return sent;
}
