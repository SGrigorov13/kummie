import { resolve } from "node:path";
import { articleProblems, groups, parseArticle, tourProblems, type Block } from "@kummie/core";
import { describe, expect, it } from "vitest";
import { parseArticleFile, readContent } from "./files";

const dir = resolve(import.meta.dirname, "../../content");

describe("prepared content (D11)", () => {
  it("has 10 Magazine and 5 Chingu Desk articles that could be published as they are (D-106)", async () => {
    const { articles } = await readContent(dir);
    expect(articles.filter((a) => a.section === "magazine")).toHaveLength(10);
    expect(articles.filter((a) => a.section === "teen")).toHaveLength(5);
    for (const a of articles)
      expect({ key: a.key, problems: articleProblems({ ...a.input, section: a.section }) }).toEqual({
        key: a.key,
        problems: [],
      });
    for (const locale of ["bg", "en"] as const)
      expect(new Set(articles.map((a) => `${a.section}/${a.input.slug[locale]}`)).size).toBe(15);
  });

  it("has the same structure in both languages and needs no shop", async () => {
    const { articles } = await readContent(dir);
    const shape = (blocks: readonly Block[]) =>
      blocks.map((b) => (b.t === "ul" || b.t === "ol" ? `${b.t}${b.items.length}` : b.t));
    for (const a of articles) {
      const bg = parseArticle(a.input.body.bg);
      expect({ key: a.key, shape: shape(bg) }).toEqual({
        key: a.key,
        shape: shape(parseArticle(a.input.body.en)),
      });
      expect(bg.some((b) => b.t === "product")).toBe(false);
      expect(a.input.body.bg + a.input.body.en).not.toMatch(/\]\(\/(bg|en)\/shop/);
    }
  });

  it("has facts for exactly the seeded groups", async () => {
    const content = await readContent(dir);
    expect(content.groups.map((g) => g.id).toSorted()).toEqual(groups.map((g) => g.id).toSorted());
    for (const g of content.groups) {
      expect(new Set(g.members).size).toBe(g.members.length);
      expect(g.description.bg && g.description.en).toBeTruthy();
    }
  });

  it("has tours that could be published as they are, in three languages (D15)", async () => {
    const { tours } = await readContent(dir);
    const ids = new Set(groups.map((g) => g.id));
    expect(new Set(tours.map((x) => x.key)).size).toBe(tours.length);
    for (const { key, input } of tours) {
      expect({ key, problems: tourProblems(input) }).toEqual({ key, problems: [] });
      expect(ids.has(input.groupId)).toBe(true);
      const days = input.dates.map((d) => d.date);
      expect(days).toEqual(days.toSorted());
      for (const text of [input.name, input.description, input.prices, ...input.dates.map((d) => d.city)])
        if (text) expect({ key, ok: !!(text.bg && text.en && text.ro) }).toEqual({ key, ok: true });
      expect(input.description).not.toBeNull();
    }
  });

  it("refuses a file without the English half", () => {
    expect(() => parseArticleFile("x", "---\nsection: teen\n---\nтекст\n")).toThrow(/x\.md/);
  });
});
