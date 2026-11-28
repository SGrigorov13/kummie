/**
 * Split shipments (M2 item 13, D-064, D-073): an order ships in one parcel when its parts reach
 * the hub close together; when the first part has waited at the hub more than 3 days for the rest,
 * what is there goes out on its own. Pure function; the API reads the lines and packs.
 */

/** Days the first part waits at the hub for the rest before it ships alone. */
export const SPLIT_AFTER_DAYS = 3;

export type PackSource = {
  id: string;
  /** Units ordered minus units refunded instead of shipped. */
  need: number;
  /** Units counted at the hub (0 while the batch is not received). */
  received: number;
  /** When the line's batch was received at the hub; null while it is on its way. */
  arrivedAt: Date | null;
  /** Units already in a parcel (not cancelled). */
  packed: number;
};

export type PackPlan = {
  /** Units to put into the next parcel, per line. */
  lines: { id: string; qty: number }[];
  /** After this parcel nothing is left to send. */
  final: boolean;
  /** The next parcel can be packed now (everything is here, or the first part waited long enough). */
  ready: boolean;
};

export function packPlan(lines: readonly PackSource[], now: Date): PackPlan {
  const plan: { id: string; qty: number }[] = [];
  let missing = 0;
  let firstArrived: number | null = null;
  for (const line of lines) {
    const atHub = line.arrivedAt ? Math.min(line.received, line.need) : 0;
    const packable = Math.max(0, atHub - line.packed);
    missing += Math.max(0, line.need - Math.max(atHub, line.packed));
    if (packable > 0) {
      plan.push({ id: line.id, qty: packable });
      const at = line.arrivedAt?.getTime() ?? null;
      if (at !== null && (firstArrived === null || at < firstArrived)) firstArrived = at;
    }
  }
  const final = missing === 0;
  const waitedLongEnough =
    firstArrived !== null && now.getTime() - firstArrived > SPLIT_AFTER_DAYS * 24 * 60 * 60_000;
  return { lines: plan, final, ready: plan.length > 0 && (final || waitedLongEnough) };
}
