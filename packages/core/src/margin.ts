/**
 * Landed cost and margin (M2 item 18, D-064, D-074). The supplier price plus the shipment's
 * transport, duties and other costs, spread over its lines by value, gives each unit's landed
 * cost; the margin is the goods revenue without VAT minus that cost. Pure functions.
 */
import { splitCents } from "./cart";

export type CostLine = { id: string; qty: number; unitCostCents: number };

/**
 * Landed cost of each batch line (whole line, cents): its supplier cost plus its share of the
 * shipment's extra costs, in proportion to the supplier cost. The shares add up exactly.
 */
export function landedCosts(lines: readonly CostLine[], extraCents: number): Map<string, number> {
  const base = lines.map((l) => l.qty * l.unitCostCents);
  const shares = splitCents(Math.max(0, extraCents), base);
  return new Map(lines.map((l, i) => [l.id, (base[i] ?? 0) + (shares[i] ?? 0)]));
}

/** Revenue without VAT, cost and margin of the units of an order line that were not refunded. */
export function lineMargin(input: {
  qty: number;
  refundedQty: number;
  lineTotalCents: number;
  vatCents: number;
  /** Landed cost of the whole line (all `qty` units); null while the goods are not ordered yet. */
  landedCents: number | null;
}): { units: number; revenueCents: number; costCents: number | null; marginCents: number | null } {
  const units = Math.max(0, input.qty - input.refundedQty);
  const share = (cents: number) => (input.qty === 0 ? 0 : Math.round((cents * units) / input.qty));
  const revenueCents = share(input.lineTotalCents - input.vatCents);
  const costCents = input.landedCents === null ? null : share(input.landedCents);
  return {
    units,
    revenueCents,
    costCents,
    marginCents: costCents === null ? null : revenueCents - costCents,
  };
}

/** Margin as a share of the revenue, one decimal (e.g. 23.4 for 23.4 %); null without revenue. */
export function marginPercent(marginCents: number, revenueCents: number): number | null {
  if (revenueCents <= 0) return null;
  return Math.round((marginCents / revenueCents) * 1000) / 10;
}
