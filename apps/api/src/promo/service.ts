import type { AdminPromoCodeList, PromoCodeInput, PromoCodeUpdate } from "@kummie/contracts";
import {
  normalisePromoCode,
  PROMO_RESERVATION_MINUTES,
  promoEffects,
  promoProblem,
  type PromoProblem,
} from "@kummie/core";
import { and, desc, eq, gt, notInArray, or, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { carts, customers, orders, promoCodes } from "../db/schema";
import type { Tx } from "../shop/basics";

export class PromoError extends Error {
  constructor(
    readonly code: "not_found" | "exists" | PromoProblem,
    message: string,
  ) {
    super(message);
    this.name = "PromoError";
  }
}

type Db = Database | Tx;
type PromoRow = typeof promoCodes.$inferSelect;

/** Orders placed with the code: paid ones, and unpaid ones from the last hour; never cancelled or refunded. */
async function usage(db: Db, promoId: string, customerId: string, now: Date) {
  const since = new Date(now.getTime() - PROMO_RESERVATION_MINUTES * 60_000);
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      mine: sql<number>`count(*) filter (where ${orders.customerId} = ${customerId})::int`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.promoCodeId, promoId),
        notInArray(orders.status, ["cancelled", "refunded"]),
        or(sql`${orders.status} <> 'pending_payment'`, gt(orders.createdAt, since)),
      ),
    );
  return { total: row?.total ?? 0, mine: row?.mine ?? 0 };
}

async function problemFor(db: Db, promo: PromoRow, customerId: string, now: Date) {
  const [customer] = await db
    .select({ email: customers.email })
    .from(customers)
    .where(eq(customers.id, customerId));
  const used = await usage(db, promo.id, customerId, now);
  return promoProblem({
    code: promo,
    now,
    email: customer?.email ?? null,
    usedTotal: used.total,
    usedByCustomer: used.mine,
  });
}

/**
 * The cart's code as things stand: its problem (if any) and what it changes. Only a code without
 * a problem changes anything; guests never have one.
 */
export async function cartPromo(db: Db, promoId: string | null, customerId: string | null, now = new Date()) {
  if (!promoId || !customerId) return null;
  const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.id, promoId));
  if (!promo) return null;
  const problem = await problemFor(db, promo, customerId, now);
  return { promo, problem, effects: promoEffects(problem ? null : promo.kind, promo.maxDiscountCents) };
}

/** A member enters a code in the cart: refused with the reason when it cannot be used now. */
export async function applyPromo(
  db: Database,
  cartId: string,
  customerId: string,
  input: string,
  now = new Date(),
) {
  const code = normalisePromoCode(input);
  const [promo] = code ? await db.select().from(promoCodes).where(eq(promoCodes.code, code)) : [];
  if (!promo) throw new PromoError("not_found", "No such code");
  const problem = await problemFor(db, promo, customerId, now);
  if (problem) throw new PromoError(problem, "This code cannot be used now");
  await db.update(carts).set({ promoCodeId: promo.id, updatedAt: now }).where(eq(carts.id, cartId));
}

export async function removePromo(db: Database, cartId: string) {
  await db.update(carts).set({ promoCodeId: null, updatedAt: new Date() }).where(eq(carts.id, cartId));
}

/** At checkout, inside the order transaction: the uses are checked again under a lock. */
export async function reservePromo(tx: Tx, promoId: string, customerId: string, now = new Date()) {
  const [promo] = await tx.select().from(promoCodes).where(eq(promoCodes.id, promoId)).for("update");
  if (!promo) throw new PromoError("not_found", "No such code");
  const problem = await problemFor(tx, promo, customerId, now);
  if (problem) throw new PromoError(problem, "This code cannot be used now");
}

// ---------- Admin ----------

export async function listPromoCodes(db: Database, now = new Date()): Promise<AdminPromoCodeList> {
  const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.startsAt)).limit(100);
  const items = [];
  for (const r of rows) {
    const used = await usage(db, r.id, "00000000-0000-0000-0000-000000000000", now);
    items.push({
      id: r.id,
      code: r.code,
      kind: r.kind,
      note: r.note,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      totalUses: r.totalUses,
      onePerCustomer: r.onePerCustomer,
      audienceSize: r.audience ? r.audience.length : null,
      maxDiscountCents: r.maxDiscountCents,
      active: r.active,
      used: used.total,
    });
  }
  return { items };
}

export async function createPromoCode(db: Database, input: PromoCodeInput) {
  const audience = input.audience?.length
    ? [...new Set(input.audience.map((e) => e.trim().toLowerCase()))]
    : null;
  const [row] = await db
    .insert(promoCodes)
    .values({
      code: input.code.trim().toUpperCase(),
      kind: input.kind,
      note: input.note ?? "",
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      totalUses: input.totalUses,
      onePerCustomer: input.onePerCustomer,
      maxDiscountCents: input.kind === "double_value" ? (input.maxDiscountCents ?? null) : null,
      audience,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new PromoError("exists", "A code with this name already exists");
  return row;
}

/** Stop or start a code, or set its cap (decided later per campaign, D-086; new carts only). */
export async function updatePromoCode(db: Database, id: string, update: PromoCodeUpdate) {
  const [row] = await db.select().from(promoCodes).where(eq(promoCodes.id, id));
  if (!row) throw new PromoError("not_found", "No such code");
  await db
    .update(promoCodes)
    .set({
      ...(update.active === undefined ? {} : { active: update.active }),
      ...(update.maxDiscountCents === undefined || row.kind !== "double_value"
        ? {}
        : { maxDiscountCents: update.maxDiscountCents }),
      updatedAt: new Date(),
    })
    .where(eq(promoCodes.id, id));
}
