import { randomBytes } from "node:crypto";
import type { AdminClubDrop, ClubDropInput, ClubDropItemInput, ClubDropView } from "@kummie/contracts";
import { DROP_RESERVATION_MINUTES, dropOpen, dropRemaining, sofiaDateTime } from "@kummie/core";
import { t } from "@kummie/i18n";
import { and, desc, eq, gt, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import {
  carts,
  clubDropItems,
  clubDrops,
  consents,
  customers,
  orderLines,
  orders,
  products,
  variants,
} from "../db/schema";
import { enqueue } from "../jobs/outbox";
import type { Tx } from "../shop/basics";

export class ClubDropError extends Error {
  constructor(
    readonly code: "not_found" | "not_allowed" | "sold_out",
    message: string,
  ) {
    super(message);
    this.name = "ClubDropError";
  }
}

type Drop = typeof clubDrops.$inferSelect;
export type DropItemRow = typeof clubDropItems.$inferSelect;

/** The cart's Club Drop when it is open right now (otherwise the normal rules apply). */
export async function openDropFor(db: Database | Tx, dropId: string | null, now = new Date()) {
  if (!dropId) return null;
  const [drop] = await db.select().from(clubDrops).where(eq(clubDrops.id, dropId));
  if (!drop || !dropOpen(drop, now)) return null;
  const items = await db.select().from(clubDropItems).where(eq(clubDropItems.dropId, drop.id));
  return { drop, items };
}

/**
 * Units of each limited item taken: in paid orders of the drop (not cancelled or refunded), and in
 * unpaid ones placed within the last hour (a short reservation, then free again).
 */
export async function takenUnits(db: Database | Tx, dropId: string, now = new Date()) {
  const since = new Date(now.getTime() - DROP_RESERVATION_MINUTES * 60_000);
  const rows = await db
    .select({
      variantId: orderLines.variantId,
      qty: sql<number>`sum(${orderLines.qty} - ${orderLines.refundedQty})::int`,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        eq(orders.clubDropId, dropId),
        notInArray(orders.status, ["cancelled", "refunded"]),
        or(sql`${orders.status} <> 'pending_payment'`, gt(orders.createdAt, since)),
      ),
    )
    .groupBy(orderLines.variantId);
  return new Map(rows.map((r) => [r.variantId ?? "", r.qty]));
}

async function itemDetails(db: Database | Tx, items: readonly DropItemRow[]) {
  if (items.length === 0) return [];
  const rows = await db
    .select({
      id: variants.id,
      sku: variants.sku,
      version: variants.version,
      slug: products.slug,
      title: products.title,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      inArray(
        variants.id,
        items.map((i) => i.variantId),
      ),
    );
  return items.map((i) => ({ item: i, v: rows.find((r) => r.id === i.variantId) }));
}

/** The page behind the link (anyone with the link can look; buying needs an account). */
export async function dropView(db: Database, token: string, now = new Date()): Promise<ClubDropView> {
  const [drop] = await db.select().from(clubDrops).where(eq(clubDrops.token, token));
  if (!drop) throw new ClubDropError("not_found", "No such Club Drop");
  const items = await db.select().from(clubDropItems).where(eq(clubDropItems.dropId, drop.id));
  const taken = await takenUnits(db, drop.id, now);
  return {
    name: drop.name,
    startsAt: drop.startsAt.toISOString(),
    endsAt: drop.endsAt.toISOString(),
    open: dropOpen(drop, now),
    items: (await itemDetails(db, items)).map(({ item, v }) => ({
      variantId: item.variantId,
      slug: v?.slug ?? "",
      title: v?.title ?? "",
      version: v?.version ?? "",
      kummiesPrice: item.kummiesPrice,
      unitLimit: item.unitLimit,
      remaining: dropRemaining(item.unitLimit, taken.get(item.variantId) ?? 0),
    })),
  };
}

/** A member opens the link: the drop's rules apply to their cart until it ends. */
export async function enterDrop(db: Database, cartId: string, token: string, now = new Date()) {
  const [drop] = await db.select().from(clubDrops).where(eq(clubDrops.token, token));
  if (!drop) throw new ClubDropError("not_found", "No such Club Drop");
  if (!dropOpen(drop, now)) throw new ClubDropError("not_allowed", "This Club Drop is not open");
  await db.update(carts).set({ clubDropId: drop.id, updatedAt: now }).where(eq(carts.id, cartId));
}

/** At checkout, inside the order transaction: limited units are never sold beyond the limit. */
export async function reserveDropUnits(
  tx: Tx,
  dropId: string,
  wanted: readonly { variantId: string; qty: number }[],
  now = new Date(),
) {
  const items = await tx.select().from(clubDropItems).where(eq(clubDropItems.dropId, dropId)).for("update");
  if (items.length === 0) return;
  const taken = await takenUnits(tx, dropId, now);
  for (const w of wanted) {
    const item = items.find((i) => i.variantId === w.variantId);
    if (!item) continue;
    if (dropRemaining(item.unitLimit, taken.get(item.variantId) ?? 0) < w.qty)
      throw new ClubDropError("sold_out", "A limited item is sold out");
  }
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

const linkFor = (webUrl: string, locale: string, token: string) =>
  `${webUrl.replace(/\/$/, "")}/${locale}/club/drop/${token}`;

async function toAdmin(db: Database, drop: Drop, webUrl: string, now: Date): Promise<AdminClubDrop> {
  const items = await db.select().from(clubDropItems).where(eq(clubDropItems.dropId, drop.id));
  const taken = await takenUnits(db, drop.id, now);
  return {
    id: drop.id,
    name: drop.name,
    startsAt: drop.startsAt.toISOString(),
    endsAt: drop.endsAt.toISOString(),
    open: dropOpen(drop, now),
    link: linkFor(webUrl, "bg", drop.token),
    emailSentAt: drop.emailSentAt?.toISOString() ?? null,
    items: (await itemDetails(db, items)).map(({ item, v }) => ({
      sku: v?.sku ?? "",
      title: v?.title ?? "",
      version: v?.version ?? "",
      kummiesPrice: item.kummiesPrice,
      unitLimit: item.unitLimit,
      sold: taken.get(item.variantId) ?? 0,
      remaining: dropRemaining(item.unitLimit, taken.get(item.variantId) ?? 0),
    })),
  };
}

export async function listDrops(db: Database, webUrl: string, now = new Date()) {
  const rows = await db.select().from(clubDrops).orderBy(desc(clubDrops.startsAt)).limit(50);
  return { items: await Promise.all(rows.map((d) => toAdmin(db, d, webUrl, now))) };
}

export async function createDrop(db: Database, input: ClubDropInput) {
  const [drop] = await db
    .insert(clubDrops)
    .values({
      name: input.name,
      token: randomBytes(18).toString("base64url"),
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
    })
    .returning();
  if (!drop) throw new Error("drop not created");
  return drop;
}

export async function setDropItem(db: Database, dropId: string, input: ClubDropItemInput) {
  const [drop] = await db.select().from(clubDrops).where(eq(clubDrops.id, dropId));
  if (!drop) throw new ClubDropError("not_found", "No such Club Drop");
  const [variant] = await db
    .select({ id: variants.id })
    .from(variants)
    .where(eq(sql`upper(${variants.sku})`, input.sku.toUpperCase()));
  if (!variant) throw new ClubDropError("not_found", "No version with this SKU");
  await db
    .insert(clubDropItems)
    .values({ dropId, variantId: variant.id, kummiesPrice: input.kummiesPrice, unitLimit: input.unitLimit })
    .onConflictDoUpdate({
      target: [clubDropItems.dropId, clubDropItems.variantId],
      set: { kummiesPrice: input.kummiesPrice, unitLimit: input.unitLimit },
    });
}

export async function removeDropItem(db: Database, dropId: string, sku: string) {
  const [variant] = await db
    .select({ id: variants.id })
    .from(variants)
    .where(eq(sql`upper(${variants.sku})`, sku.toUpperCase()));
  if (!variant) return;
  await db
    .delete(clubDropItems)
    .where(and(eq(clubDropItems.dropId, dropId), eq(clubDropItems.variantId, variant.id)));
}

/** The link to every member whose latest "Club drops" choice is on (once per member, D-080). */
export async function sendDropEmails(db: Database, dropId: string, webUrl: string): Promise<number> {
  const [drop] = await db.select().from(clubDrops).where(eq(clubDrops.id, dropId));
  if (!drop) throw new ClubDropError("not_found", "No such Club Drop");
  const latest = db
    .selectDistinctOn([consents.customerId], {
      customerId: consents.customerId,
      granted: consents.granted,
    })
    .from(consents)
    .where(eq(consents.kind, "notify_club_drops"))
    .orderBy(consents.customerId, desc(consents.at))
    .as("latest");
  const members = await db
    .select({ id: customers.id, email: customers.email, name: customers.name, locale: customers.locale })
    .from(latest)
    .innerJoin(customers, eq(customers.id, latest.customerId))
    .where(and(eq(latest.granted, true), isNull(customers.deletedAt)));
  let queued = 0;
  for (const m of members) {
    const key = `club-drop:${drop.id}:${m.id}`;
    const site = `${webUrl.replace(/\/$/, "")}/${m.locale}`;
    await db.transaction((tx) =>
      enqueue(
        tx,
        "email",
        {
          to: m.email,
          subject: t(m.locale, "email.clubDrop.subject", { name: drop.name }),
          text: [
            t(m.locale, "email.clubDrop.body", {
              name: m.name,
              drop: drop.name,
              until: `${sofiaDateTime(drop.endsAt).date} ${sofiaDateTime(drop.endsAt).time.slice(0, 5)}`,
              link: linkFor(webUrl, m.locale, drop.token),
            }),
            "",
            t(m.locale, "email.signoff", { site }),
          ].join("\n"),
          locale: m.locale,
          category: "marketing",
          idempotencyKey: key,
        },
        key,
      ),
    );
    queued += 1;
  }
  await db
    .update(clubDrops)
    .set({ emailSentAt: new Date(), updatedAt: new Date() })
    .where(eq(clubDrops.id, drop.id));
  return queued;
}
