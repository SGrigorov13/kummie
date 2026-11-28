import type { BatchCosts, MarginReport, MarginRow } from "@kummie/contracts";
import { businessDay, landedCosts, lineMargin, marginPercent } from "@kummie/core";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { batches, batchLines, orderLines, orders, suppliers } from "../db/schema";
import { toCsv } from "../documents/reports";
import { OperationsError } from "../operations/service";
import { orderNumber } from "../shop/basics";

/** Orders that count as sales: paid and not cancelled before payment. */
const SOLD = sql`${orders.paidAt} is not null`;
const inSofiaMonth = (column: unknown, year: number, month: number) =>
  sql`extract(year from (${column} at time zone 'Europe/Sofia')) = ${year} and extract(month from (${column} at time zone 'Europe/Sofia')) = ${month}`;

/** Transport, duties and other costs of a supplier shipment (admin, any time after ordering). */
export async function setBatchCosts(db: Database, batchId: string, costs: BatchCosts) {
  const [batch] = await db.select({ status: batches.status }).from(batches).where(eq(batches.id, batchId));
  if (!batch) throw new OperationsError("not_found", "No such batch");
  if (batch.status === "open" || batch.status === "closed")
    throw new OperationsError("not_allowed", "Costs are entered once the batch is ordered");
  await db
    .update(batches)
    .set({
      transportCents: costs.transportCents,
      dutyCents: costs.dutyCents,
      extraCostCents: costs.otherCents,
      updatedAt: new Date(),
    })
    .where(eq(batches.id, batchId));
}

/**
 * Goods revenue without VAT, landed cost and margin for the orders paid in a month (D-074): per
 * line, per order and per product. A line whose goods are not ordered yet has no cost and is left
 * out of the sums (counted in `linesWithoutCost`).
 */
export async function marginReport(db: Database, year: number, month: number): Promise<MarginReport> {
  const lines = await db
    .select({
      line: orderLines,
      seq: orders.seq,
      paidAt: orders.paidAt,
      batchLineId: batchLines.id,
      batchId: batchLines.batchId,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .leftJoin(batchLines, eq(batchLines.orderLineId, orderLines.id))
    .where(and(SOLD, inSofiaMonth(orders.paidAt, year, month)))
    .orderBy(asc(orders.seq), asc(orderLines.position));
  const orderRows = await db
    .select({
      shippingCents: orders.shippingCents,
      shippingVatCents: orders.shippingVatCents,
      status: orders.status,
    })
    .from(orders)
    .where(and(SOLD, inSofiaMonth(orders.paidAt, year, month)));

  // Landed cost needs every line of each batch (the extra costs are spread over all of them).
  const batchIds = [...new Set(lines.map((l) => l.batchId).filter((id): id is string => !!id))];
  const [batchRows, allBatchLines] = batchIds.length
    ? await Promise.all([
        db
          .select({ batch: batches, supplier: suppliers.name })
          .from(batches)
          .innerJoin(suppliers, eq(suppliers.id, batches.supplierId))
          .where(inArray(batches.id, batchIds)),
        db
          .select({
            id: batchLines.id,
            batchId: batchLines.batchId,
            qty: batchLines.qty,
            unitCostCents: batchLines.unitCostCents,
          })
          .from(batchLines)
          .where(and(inArray(batchLines.batchId, batchIds), isNotNull(batchLines.id))),
      ])
    : [[], []];
  const landed = new Map<string, number>();
  for (const { batch } of batchRows) {
    const extra = batch.transportCents + batch.dutyCents + batch.extraCostCents;
    for (const [id, cents] of landedCosts(
      allBatchLines.filter((l) => l.batchId === batch.id),
      extra,
    ))
      landed.set(id, cents);
  }

  const rows: MarginRow[] = lines.map(({ line, seq, paidAt, batchLineId, batchId }) => {
    const m = lineMargin({
      qty: line.qty,
      refundedQty: line.refundedQty,
      lineTotalCents: line.lineTotalCents - line.discountCents,
      vatCents: line.vatCents,
      landedCents: batchLineId ? (landed.get(batchLineId) ?? null) : null,
    });
    const b = batchRows.find((r) => r.batch.id === batchId);
    return {
      orderNumber: orderNumber(seq),
      paidOn: businessDay(paidAt ?? new Date()),
      sku: line.sku,
      title: line.title,
      version: line.version,
      units: m.units,
      revenueCents: m.revenueCents,
      costCents: m.costCents,
      marginCents: m.marginCents,
      supplier: b?.supplier ?? null,
      poReference: b?.batch.poReference ?? null,
    };
  });

  const known = rows.filter((r) => r.costCents !== null && r.units > 0);
  const sum = (list: readonly MarginRow[]) => {
    const revenueCents = list.reduce((s, r) => s + r.revenueCents, 0);
    const costCents = list.reduce((s, r) => s + (r.costCents ?? 0), 0);
    const marginCents = revenueCents - costCents;
    return { revenueCents, costCents, marginCents, marginPercent: marginPercent(marginCents, revenueCents) };
  };
  const byOrder = [...new Set(known.map((r) => r.orderNumber))].map((number) => {
    const of = known.filter((r) => r.orderNumber === number);
    return { orderNumber: number, paidOn: of[0]?.paidOn ?? "", ...sum(of) };
  });
  const byProduct = [...new Set(known.map((r) => r.sku))]
    .map((sku) => {
      const of = known.filter((r) => r.sku === sku);
      return { sku, title: of[0]?.title ?? "", units: of.reduce((s, r) => s + r.units, 0), ...sum(of) };
    })
    .toSorted((a, b) => b.marginCents - a.marginCents);

  return {
    year,
    month,
    totals: {
      ...sum(known),
      shippingRevenueCents: orderRows
        .filter((o) => o.status !== "refunded" && o.status !== "cancelled")
        .reduce((s, o) => s + o.shippingCents - o.shippingVatCents, 0),
      linesWithoutCost: rows.filter((r) => r.costCents === null && r.units > 0).length,
    },
    byOrder,
    byProduct,
    rows,
  };
}

const euro = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));

/** One row per order line, for the ERP (semicolons, decimal comma, BOM — opens in Excel). */
export function marginCsv(report: MarginReport): string {
  return toCsv([
    [
      "Поръчка",
      "Платена",
      "SKU",
      "Продукт",
      "Версия",
      "Бройки",
      "Приход без ДДС",
      "Себестойност",
      "Марж",
      "Доставчик",
      "Сборна поръчка",
    ],
    ...report.rows.map((r) => [
      r.orderNumber,
      r.paidOn,
      r.sku,
      r.title,
      r.version,
      r.units,
      euro(r.revenueCents),
      euro(r.costCents),
      euro(r.marginCents),
      r.supplier,
      r.poReference,
    ]),
  ]);
}
