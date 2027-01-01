import { describe, expect, it } from "vitest";
import { heroEvent, heroProduct, heroSides, homeProducts } from "./home";

describe("home page (D-114)", () => {
  it("prefers the pinned product, then a KUMMIE Original, then the newest in stock", () => {
    expect(heroProduct({ pinned: "pin", newestOriginal: "own", newest: "new" })).toBe("pin");
    expect(heroProduct({ pinned: null, newestOriginal: "own", newest: "new" })).toBe("own");
    expect(heroProduct({ pinned: null, newestOriginal: null, newest: "new" })).toBe("new");
    expect(heroProduct({ pinned: null, newestOriginal: null, newest: null })).toBeNull();
  });

  it("shows the pinned event until it passes, else the nearest pre-order", () => {
    const events = [
      { id: "a", kind: "album", date: "2027-01-05" },
      { id: "b", kind: "preorder", date: "2027-01-09" },
      { id: "c", kind: "mv", date: "2027-02-01" },
    ];
    expect(heroEvent("c", events, "2027-01-01")?.id).toBe("c");
    expect(heroEvent(null, events, "2027-01-01")?.id).toBe("b");
    expect(heroEvent("a", events, "2027-01-06")?.id).toBe("b");
    expect(heroEvent(null, events, "2027-01-10")).toBeNull();
  });

  it("falls back to articles and never repeats one", () => {
    const articles = ["first", "second"];
    expect(heroSides({ shopHidden: false, product: "p", event: "e", articles })).toEqual({
      left: { kind: "product", product: "p" },
      right: { kind: "event", event: "e" },
    });
    expect(heroSides({ shopHidden: false, product: "p", event: null, articles }).right).toEqual({
      kind: "article",
      article: "first",
    });
    // A hidden shop never shows the product, even a pinned one (D-103).
    expect(heroSides({ shopHidden: true, product: "p", event: null, articles })).toEqual({
      left: { kind: "article", article: "first" },
      right: { kind: "article", article: "second" },
    });
    expect(heroSides({ shopHidden: false, product: null, event: null, articles: [] })).toEqual({
      left: null,
      right: null,
    });
  });

  it("fills the product row with the newest after the chosen ones", () => {
    const p = (slug: string) => ({ slug });
    expect(homeProducts([p("x"), p("b")], [p("a"), p("b"), p("c"), p("d")]).map((i) => i.slug)).toEqual([
      "x",
      "b",
      "a",
      "c",
    ]);
  });
});
