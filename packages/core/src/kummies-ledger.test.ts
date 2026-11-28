import { describe, expect, it } from "vitest";
import { kummiesForCents, maxKummiesBlocks, replayKummies, type LedgerEntry } from "./kummies-ledger";

const at = (day: string) => new Date(`${day}T10:00:00Z`);
const earn = (id: string, day: string, amount: number, orderId = id): LedgerEntry => ({
  id,
  kind: "earn",
  amount,
  orderId,
  earnedOn: day,
  validUntil: null,
  at: at(day),
});
const entry = (
  id: string,
  kind: LedgerEntry["kind"],
  day: string,
  amount: number,
  orderId: string | null,
): LedgerEntry => ({
  id,
  kind,
  amount,
  orderId,
  earnedOn: null,
  validUntil: null,
  at: at(day),
});

describe("Kummies ledger", () => {
  it("offers whole blocks of 100, up to the goods (no cap, D-075)", () => {
    expect(maxKummiesBlocks(250, 10_000)).toBe(2);
    expect(maxKummiesBlocks(1000, 1200)).toBe(2); // €12 of goods → two €5 blocks
    expect(maxKummiesBlocks(99, 10_000)).toBe(0);
    expect(kummiesForCents(1000)).toBe(200);
  });

  it("spends the soonest-expiring points and shows the next expiry", () => {
    const state = replayKummies(
      [
        earn("a", "2026-06-01", 60),
        earn("b", "2026-09-01", 80),
        entry("s", "spend", "2026-10-01", -100, "o3"),
      ],
      "2026-10-02",
    );
    // a (valid to 1 Dec) is used up first, then 40 of b.
    expect(state.balance).toBe(40);
    expect(state.nextExpiry).toEqual({ count: 40, validUntil: "2027-03-01" });
  });

  it("gives refunded points back with their expiry, or 30 days when it passed", () => {
    const entries = [
      earn("a", "2026-06-01", 60), // valid to 2026-12-01
      earn("b", "2026-09-01", 80), // valid to 2027-03-01
      entry("s", "spend", "2026-11-20", -100, "o3"),
      entry("r", "restore", "2026-12-10", 100, "o3"),
    ];
    const state = replayKummies(entries, "2026-12-10");
    // b's 40 come back to b; a's 60 expired on 1 Dec, so they get 30 days from the refund.
    expect(state.balance).toBe(140);
    expect(state.nextExpiry).toEqual({ count: 60, validUntil: "2027-01-09" });
  });

  it("takes points back from the order's own lot first, never below zero", () => {
    const state = replayKummies(
      [
        earn("o1", "2026-10-01", 50),
        earn("o2", "2026-10-05", 30),
        entry("v", "revoke", "2026-10-06", -100, "o1"),
      ],
      "2026-10-07",
    );
    expect(state.balance).toBe(0);
  });

  it("lists the history newest first, with the points that expired unused", () => {
    const state = replayKummies([earn("a", "2026-01-10", 40)], "2026-08-01");
    expect(state.balance).toBe(0);
    expect(state.history.map((h) => [h.kind, h.amount, h.day])).toEqual([
      ["expire", -40, "2026-07-10"],
      ["earn", 40, "2026-01-10"],
    ]);
  });
});
