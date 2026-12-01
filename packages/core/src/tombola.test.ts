import { describe, expect, it } from "vitest";
import { drawOrder, entryCounts, maskEmail, needsParent, publicWinnerName, tombolaPhase } from "./tombola";

describe("tombola", () => {
  const t = { opensAt: new Date("2027-01-01T00:00:00Z"), closesAt: new Date("2027-04-20T21:00:00Z") };

  it("moves through its phases", () => {
    expect(tombolaPhase({ ...t, drawnAt: null }, new Date("2026-12-31T00:00:00Z"))).toBe("upcoming");
    expect(tombolaPhase({ ...t, drawnAt: null }, new Date("2027-02-01T00:00:00Z"))).toBe("open");
    expect(tombolaPhase({ ...t, drawnAt: null }, new Date("2027-04-20T21:00:00Z"))).toBe("closed");
    expect(tombolaPhase({ ...t, drawnAt: new Date() }, new Date("2027-04-23T10:00:00Z"))).toBe("drawn");
  });

  it("counts a minor's entry only with a parent's yes, judged on the draw day", () => {
    expect(needsParent("2010-05-01", "2027-04-23")).toBe(true);
    expect(needsParent(null, "2027-04-23")).toBe(false);
    expect(entryCounts({ birthDate: "2010-05-01", drawDay: "2027-04-23", parentConfirmed: false })).toBe(
      false,
    );
    expect(entryCounts({ birthDate: "2010-05-01", drawDay: "2027-04-23", parentConfirmed: true })).toBe(true);
    // 18 on the day before the draw: counts without a parent
    expect(entryCounts({ birthDate: "2009-04-22", drawDay: "2027-04-23", parentConfirmed: false })).toBe(
      true,
    );
    expect(entryCounts({ birthDate: "1999-01-01", drawDay: "2027-04-23", parentConfirmed: false })).toBe(
      true,
    );
  });

  it("publishes adults by first name and initial, minors not at all", () => {
    expect(publicWinnerName("Дари Петрова", false)).toBe("Дари П.");
    expect(publicWinnerName("  Bobi  ", false)).toBe("Bobi");
    expect(publicWinnerName("Дари Петрова", true)).toBeNull();
  });

  it("orders entries by score, the same every time", () => {
    const entries = [
      { number: 3, score: "b1" },
      { number: 1, score: "a9" },
      { number: 2, score: "ff" },
    ];
    expect(drawOrder(entries)).toEqual([1, 3, 2]);
    expect(drawOrder(entries.toReversed())).toEqual([1, 3, 2]);
  });

  it("masks an e-mail address", () => {
    expect(maskEmail("parent@example.com")).toBe("p*****@example.com");
    expect(maskEmail("a@b.bg")).toBe("a***@b.bg");
  });
});
