import { describe, expect, it } from "vitest";
import {
  changedDates,
  concertIcs,
  concertTimeAtHome,
  nextSale,
  saleStart,
  tourProblems,
  type TourDateDraft,
  type TourDraft,
} from "./concerts";

const now = new Date("2027-01-02T10:00:00Z");
const source = {
  sourceKind: "seller",
  sourceUrl: "https://seller.example/x",
  checkedOn: "2027-01-02",
} as const;
const date: TourDateDraft = {
  ...source,
  date: "2027-02-14",
  time: "20:00",
  country: "DE",
  city: { bg: "Берлин", en: "Berlin" },
  venue: "Arena",
  status: "announced",
  tickets: [],
  sales: [],
};
const tour: TourDraft = {
  ...source,
  groupId: "g",
  name: { bg: "Турне", en: "Tour" },
  dates: [date],
};

describe("concerts (D14)", () => {
  it("shows the Bulgarian hour next to the local one, summer time included", () => {
    expect(concertTimeAtHome(date)).toBe("21:00");
    expect(concertTimeAtHome({ date: "2027-07-10", time: "19:30", country: "GB" })).toBe("21:30");
    expect(concertTimeAtHome({ date: "2027-03-20", time: "19:00", country: "RO" })).toBe("19:00");
    expect(concertTimeAtHome({ ...date, time: null })).toBeNull();
  });

  it("publishes nothing without a source and a checked day", () => {
    expect(tourProblems(tour, now)).toEqual([]);
    expect(tourProblems({ ...tour, sourceUrl: "http://x.example" }, now)).toEqual([
      { code: "bad_source_url" },
    ]);
    expect(tourProblems({ ...tour, dates: [] }, now)).toEqual([{ code: "no_dates" }]);
    expect(tourProblems({ ...tour, dates: [date, { ...date, checkedOn: null }] }, now)).toEqual([
      { code: "not_checked", row: 2 },
    ]);
    expect(tourProblems({ ...tour, checkedOn: "2027-01-03" }, now)).toEqual([{ code: "not_checked" }]);
    expect(
      tourProblems({ ...tour, dates: [{ ...date, date: "2027-02-30", status: "on_sale" }] }, now).map(
        (p) => p.code,
      ),
    ).toEqual(["bad_date", "missing_tickets"]);
    expect(
      tourProblems(
        { ...tour, dates: [{ ...date, tickets: [{ name: "Seller", url: "seller.example" }] }] },
        now,
      ),
    ).toEqual([{ code: "bad_ticket", row: 1 }]);
  });

  it("finds the next sale that has not opened", () => {
    const sales = [
      { kind: "general", date: "2027-01-12", time: "11:00" },
      { kind: "fan_club", date: "2027-01-01", time: "11:00" },
      { kind: "presale", date: "2027-01-11", time: "11:00" },
    ] as const;
    expect(saleStart(sales[0]).toISOString()).toBe("2027-01-12T09:00:00.000Z");
    expect(nextSale(sales, now)?.kind).toBe("presale");
    expect(nextSale(sales, new Date("2027-02-01T00:00:00Z"))).toBeNull();
  });

  it("tells followers about new, moved and cancelled dates only", () => {
    const a = { ...date, id: "a" };
    const b = { ...date, id: "b", date: "2027-03-01" };
    const old = { ...date, id: "old", date: "2026-12-01" };
    expect(changedDates([a, b, old], [a, b, { ...old, status: "cancelled" }], "2027-01-02")).toEqual([]);
    expect(changedDates([a, b], [{ ...a, sourceUrl: "https://other.example" }, b], "2027-01-02")).toEqual([]);
    expect(
      changedDates(
        [a, b],
        [
          { ...a, time: "19:00" },
          { ...b, status: "cancelled" },
          { ...b, id: "c" },
        ],
        "2027-01-02",
      ).map((d) => d.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("writes a calendar file with the exact moment, or a whole day without an hour", () => {
    const input = {
      id: "1",
      date: "2027-02-14",
      time: "20:00",
      country: "DE",
      title: "Група, Турне; Берлин — дълго заглавие, което не се побира на един ред в файла",
      place: "Arena, Берлин",
      note: "a\nb",
      url: "https://kummie.eu/bg/concerts/x",
      status: "cancelled",
      updatedAt: now,
    } as const;
    const ics = concertIcs(input);
    expect(ics).toContain("DTSTART:20270214T190000Z\r\n");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("DESCRIPTION:a\\nb");
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.replaceAll("\r\n ", "")).toContain("SUMMARY:Група\\, Турне\\; Берлин");
    expect(concertIcs({ ...input, time: null })).toContain("DTSTART;VALUE=DATE:20270214\r\n");
  });
});
