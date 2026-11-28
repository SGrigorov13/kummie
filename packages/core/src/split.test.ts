import { describe, expect, it } from "vitest";
import { packPlan } from "./split";

const now = new Date("2026-12-10T10:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe("split shipments", () => {
  it("packs everything in one parcel when all parts are here", () => {
    expect(
      packPlan(
        [
          { id: "a", need: 2, received: 2, arrivedAt: daysAgo(1), packed: 0 },
          { id: "b", need: 1, received: 1, arrivedAt: daysAgo(0), packed: 0 },
        ],
        now,
      ),
    ).toEqual({
      lines: [
        { id: "a", qty: 2 },
        { id: "b", qty: 1 },
      ],
      final: true,
      ready: true,
    });
  });

  it("waits up to 3 days for the rest, then ships what is here", () => {
    const lines = (arrived: number) => [
      { id: "a", need: 1, received: 1, arrivedAt: daysAgo(arrived), packed: 0 },
      { id: "b", need: 1, received: 0, arrivedAt: null, packed: 0 },
    ];
    expect(packPlan(lines(2), now)).toMatchObject({ final: false, ready: false });
    expect(packPlan(lines(4), now)).toEqual({ lines: [{ id: "a", qty: 1 }], final: false, ready: true });
  });

  it("sends the rest as the last parcel when it comes", () => {
    expect(
      packPlan(
        [
          { id: "a", need: 1, received: 1, arrivedAt: daysAgo(6), packed: 1 },
          { id: "b", need: 2, received: 2, arrivedAt: daysAgo(0), packed: 0 },
        ],
        now,
      ),
    ).toEqual({ lines: [{ id: "b", qty: 2 }], final: true, ready: true });
  });

  it("has nothing to pack once everything is in parcels", () => {
    expect(packPlan([{ id: "a", need: 1, received: 1, arrivedAt: daysAgo(1), packed: 1 }], now)).toEqual({
      lines: [],
      final: true,
      ready: false,
    });
  });

  it("counts units still missing at a received batch (a shortage) as not here", () => {
    expect(packPlan([{ id: "a", need: 3, received: 2, arrivedAt: daysAgo(5), packed: 0 }], now)).toEqual({
      lines: [{ id: "a", qty: 2 }],
      final: false,
      ready: true,
    });
  });
});
