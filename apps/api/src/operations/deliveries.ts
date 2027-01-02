import type { AdminDelivery, CompanySettings, DeliveryFilter } from "@kummie/contracts";
import { addWorkingDays, businessDay } from "@kummie/core";
import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { loadCompanySettings } from "../admin/settings-routes";
import type { Database } from "../db/client";
import { orders, parcels } from "../db/schema";
import { orderNumber } from "../shop/basics";
import { OperationsError, trackParcel, type OperationsDeps } from "./service";

const OPEN = ["labelled", "handed_over", "out_for_delivery", "exception"] as const;
const WITH_COURIER: readonly string[] = ["handed_over", "out_for_delivery"];

const FIELDS = {
  parcel: {
    id: parcels.id,
    number: parcels.number,
    orderId: parcels.orderId,
    carrier: parcels.carrier,
    trackingNumber: parcels.trackingNumber,
    status: parcels.status,
    handedOverAt: parcels.handedOverAt,
    deliveredAt: parcels.deliveredAt,
    lastTrackedAt: parcels.lastTrackedAt,
  },
  seq: orders.seq,
  country: orders.country,
  address: orders.address,
};
type Row = {
  parcel: Pick<
    typeof parcels.$inferSelect,
    | "id"
    | "number"
    | "orderId"
    | "carrier"
    | "trackingNumber"
    | "status"
    | "handedOverAt"
    | "deliveredAt"
    | "lastTrackedAt"
  >;
  seq: number;
  country: (typeof orders.$inferSelect)["country"];
  address: (typeof orders.$inferSelect)["address"];
};

function toDelivery(row: Row, company: CompanySettings, now: Date): AdminDelivery {
  const { parcel } = row;
  const expectedBy = parcel.handedOverAt
    ? addWorkingDays(businessDay(parcel.handedOverAt), company.courierDays[row.country].max)
    : null;
  return {
    id: parcel.id,
    number: parcel.number === null ? null : String(parcel.number),
    orderId: parcel.orderId,
    orderNumber: orderNumber(row.seq),
    carrier: parcel.carrier,
    trackingNumber: parcel.trackingNumber,
    country: row.country,
    city: row.address.city,
    status: parcel.status,
    handedOverAt: parcel.handedOverAt?.toISOString() ?? null,
    deliveredAt: parcel.deliveredAt?.toISOString() ?? null,
    lastTrackedAt: parcel.lastTrackedAt?.toISOString() ?? null,
    expectedBy,
    late: WITH_COURIER.includes(parcel.status) && expectedBy !== null && businessDay(now) > expectedBy,
  };
}

/** Admin → Доставки (D-131): parcels to customers, newest first. */
export async function listDeliveries(
  db: Database,
  query: { show: DeliveryFilter; q: string },
  now = new Date(),
): Promise<AdminDelivery[]> {
  const q = query.q.trim().replace(/[\\%_]/g, "\\$&");
  const digits = /(\d+)$/.exec(query.q.trim())?.[1];
  const rows = await db
    .select(FIELDS)
    .from(parcels)
    .innerJoin(orders, eq(orders.id, parcels.orderId))
    .where(
      and(
        query.show === "delivered"
          ? eq(parcels.status, "delivered")
          : query.show === "all"
            ? undefined
            : inArray(parcels.status, [...OPEN]),
        q
          ? or(
              ilike(parcels.trackingNumber, `%${q}%`),
              digits && digits.length <= 12 ? eq(orders.seq, Number(digits)) : undefined,
              digits && digits.length <= 12 ? eq(parcels.number, Number(digits)) : undefined,
            )
          : undefined,
      ),
    )
    .orderBy(
      // Problems, then the longest on their way: with many open parcels the late ones are never cut off.
      ...(query.show === "problem"
        ? [desc(eq(parcels.status, "exception")), asc(parcels.handedOverAt)]
        : [desc(parcels.createdAt)]),
    )
    .limit(300);
  const company = await loadCompanySettings(db);
  const items = rows.map((r) => toDelivery(r, company, now));
  return query.show === "problem" ? items.filter((d) => d.late || d.status === "exception") : items;
}

/** "Провери сега": asks the courier about one parcel without waiting for the next round. */
export async function checkDelivery(deps: OperationsDeps, id: string, now = new Date()) {
  const [parcel] = await deps.db.select().from(parcels).where(eq(parcels.id, id));
  if (!parcel) throw new OperationsError("not_found", "No such parcel");
  const carrier = deps.carriers.find((c) => c.name === parcel.carrier);
  // After a problem the regular round no longer asks, so this is how the parcel is seen to arrive.
  if (!(WITH_COURIER.includes(parcel.status) || parcel.status === "exception") || !carrier)
    throw new OperationsError("not_allowed", "The parcel is not with a courier we can ask");
  let changed: boolean;
  try {
    changed = await trackParcel(deps, carrier, parcel, now);
  } catch (error) {
    throw new OperationsError("not_allowed", error instanceof Error ? error.message : String(error));
  }
  if (changed) deps.kick?.();
  const [row] = await deps.db
    .select(FIELDS)
    .from(parcels)
    .innerJoin(orders, eq(orders.id, parcels.orderId))
    .where(eq(parcels.id, id));
  if (!row) throw new OperationsError("not_found", "No such parcel");
  return toDelivery(row, await loadCompanySettings(deps.db), now);
}
