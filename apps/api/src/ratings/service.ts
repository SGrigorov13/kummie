import type { AdminRating, OrderDetail, RatingRequest } from "@kummie/contracts";
import { businessDay, isLowRating, ratingOpenUntil, ratingSummary } from "@kummie/core";
import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { loadCompanySettings } from "../admin/settings-routes";
import type { Database } from "../db/client";
import { orderRatings, orders } from "../db/schema";
import { enqueue } from "../jobs/outbox";
import { deliveredDay } from "../returns/view";
import { orderNumber, type OrderRow } from "../shop/basics";

export class RatingError extends Error {
  constructor(
    readonly code: "not_found" | "not_allowed",
    message: string,
  ) {
    super(message);
    this.name = "RatingError";
  }
}

/** Open from delivery until 30 days after it (D-072). */
export async function canRate(db: Database, order: OrderRow, now = new Date()): Promise<boolean> {
  if (order.status !== "delivered") return false;
  const day = await deliveredDay(db, order.id);
  return !!day && businessDay(now) <= ratingOpenUntil(day);
}

export async function orderRating(db: Database, orderId: string): Promise<OrderDetail["rating"]> {
  const [row] = await db.select().from(orderRatings).where(eq(orderRatings.orderId, orderId));
  return row ? { stars: row.stars, comment: row.comment } : null;
}

/**
 * The customer rates (or re-rates) the order. A low rating (1–3) goes to the shop mailbox at once
 * so the mistake is put right — and the answer never depends on the rating (D-064).
 */
export async function rateOrder(db: Database, order: OrderRow, request: RatingRequest, kick?: () => void) {
  if (!(await canRate(db, order))) throw new RatingError("not_allowed", "This order cannot be rated now");
  const company = await loadCompanySettings(db);
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(orderRatings).where(eq(orderRatings.orderId, order.id));
    const [saved] = await tx
      .insert(orderRatings)
      .values({ orderId: order.id, stars: request.stars, comment: request.comment })
      .onConflictDoUpdate({
        target: orderRatings.orderId,
        // A changed rating is looked at again.
        set: {
          stars: request.stars,
          comment: request.comment,
          updatedAt: new Date(),
          handledAt: null,
          handledBy: null,
          handledNote: null,
        },
      })
      .returning();
    if (!saved || !isLowRating(saved.stars) || !company.contactEmail) return;
    if (
      before &&
      isLowRating(before.stars) &&
      before.stars === saved.stars &&
      before.comment === saved.comment
    )
      return;
    const number = orderNumber(order.seq);
    const key = `rating-low:${saved.id}:${saved.updatedAt.getTime()}`;
    await enqueue(
      tx,
      "email",
      {
        to: company.contactEmail,
        subject: `Ниска оценка ${saved.stars}★ за поръчка ${number}`,
        text: `${order.address.name} (${order.email}) оцени поръчка ${number} с ${saved.stars} от 5.\n\n${saved.comment ?? "(без коментар)"}\n\nСвържи се с клиента и оправи нещата. Админ → Оценки. Компенсацията не зависи от оценката и не искаме от клиента да я сменя.`,
        locale: "bg",
        category: "transactional",
        idempotencyKey: key,
      },
      key,
    );
  });
  kick?.();
}

/** Admin → Оценки: every rating (or only the low ones), newest first, and the summary over all. */
export async function listRatings(db: Database, lowOnly: boolean) {
  const rows = await db
    .select({ r: orderRatings, o: orders })
    .from(orderRatings)
    .innerJoin(orders, eq(orders.id, orderRatings.orderId))
    .where(lowOnly ? lte(orderRatings.stars, 3) : undefined)
    .orderBy(desc(orderRatings.updatedAt))
    .limit(300);
  const all = await db.select({ stars: orderRatings.stars }).from(orderRatings);
  const summary = ratingSummary(all.map((r) => r.stars));
  const items: AdminRating[] = rows.map(({ r, o }) => ({
    id: r.id,
    orderId: o.id,
    orderNumber: orderNumber(o.seq),
    name: o.address.name,
    email: o.email,
    stars: r.stars,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    low: isLowRating(r.stars),
    handledAt: r.handledAt?.toISOString() ?? null,
    handledNote: r.handledNote,
  }));
  return { items, ...summary };
}

/** Staff write down what they did for the customer. */
export async function markRatingHandled(db: Database, id: string, note: string, actor: string) {
  const updated = await db
    .update(orderRatings)
    .set({ handledAt: new Date(), handledBy: actor, handledNote: note })
    .where(and(eq(orderRatings.id, id), isNull(orderRatings.handledAt)))
    .returning({ id: orderRatings.id });
  if (updated.length === 0) {
    const [exists] = await db
      .select({ id: orderRatings.id })
      .from(orderRatings)
      .where(eq(orderRatings.id, id));
    throw exists
      ? new RatingError("not_allowed", "Already handled")
      : new RatingError("not_found", "No such rating");
  }
}
