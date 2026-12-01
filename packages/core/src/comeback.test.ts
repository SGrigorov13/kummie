import { describe, expect, it } from "vitest";
import { comebackMoved, comebackProblems, comebackUpcoming, inQuietHours, nextSendTime } from "./comeback";

describe("comeback calendar", () => {
  it("waits for 08:00 Sofia time in quiet hours", () => {
    // 1 December: Sofia is UTC+2.
    expect(inQuietHours(new Date("2026-12-01T12:00:00Z"))).toBe(false);
    expect(nextSendTime(new Date("2026-12-01T12:00:00Z")).toISOString()).toBe("2026-12-01T12:00:00.000Z");
    // 23:30 Sofia → next day 08:00 Sofia (06:00 UTC).
    expect(nextSendTime(new Date("2026-12-01T21:30:00Z")).toISOString()).toBe("2026-12-02T06:00:00.000Z");
    // 03:00 Sofia → same day 08:00 Sofia.
    expect(nextSendTime(new Date("2026-12-02T01:00:00Z")).toISOString()).toBe("2026-12-02T06:00:00.000Z");
    // Summer time (UTC+3): 22:10 Sofia on 30 June → 1 July 08:00 Sofia (05:00 UTC).
    expect(nextSendTime(new Date("2027-06-30T19:10:00Z")).toISOString()).toBe("2027-07-01T05:00:00.000Z");
  });

  it("needs both languages, a real date and an https source", () => {
    const entry = {
      groupId: "illit",
      kind: "album",
      title: { bg: "Мини албум", en: "Mini album" },
      date: "2027-02-14",
      time: "11:00",
      sourceName: "официалният акаунт на агенцията",
      sourceUrl: "https://example.com/notice",
    };
    expect(comebackProblems(entry)).toEqual([]);
    expect(
      comebackProblems({
        ...entry,
        title: { bg: "Мини албум", en: "" },
        date: "2027-02-30",
        time: "25:00",
        sourceUrl: "http://example.com",
      }),
    ).toEqual([
      { code: "missing_title", locale: "en" },
      { code: "bad_date" },
      { code: "bad_time" },
      { code: "bad_source_url" },
    ]);
    expect(comebackProblems({ ...entry, time: null })).toEqual([]);
  });

  it("notices a moved date or time and archives past entries", () => {
    expect(comebackMoved({ date: "2027-02-14", time: null }, { date: "2027-02-14", time: null })).toBe(false);
    expect(comebackMoved({ date: "2027-02-14", time: null }, { date: "2027-02-15", time: null })).toBe(true);
    expect(comebackUpcoming({ date: "2027-02-14" }, "2027-02-14")).toBe(true);
    expect(comebackUpcoming({ date: "2027-02-13" }, "2027-02-14")).toBe(false);
  });
});
