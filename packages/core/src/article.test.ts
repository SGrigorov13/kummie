import { describe, expect, it } from "vitest";
import {
  articleLive,
  articleProblems,
  articleSkus,
  parseArticle,
  parseInline,
  slugify,
  type ArticleDraft,
} from "./article";

const IMG = "0b5e8a4c-1f2d-4c3b-9a8e-7d6c5b4a3f21";

describe("article Markdown subset", () => {
  it("reads headings, paragraphs, lists, quotes, images and product blocks", () => {
    const blocks = parseArticle(
      [
        "## Какво е фотокарта",
        "Малка снимка,",
        "която идва с **албума**.",
        "",
        "- джоб",
        "- *протектор*",
        "",
        "1. първо",
        "2. второ",
        "> Цитат",
        `![Биндер на бюро](image:${IMG})`,
        "{{product:KUM-BINDER-1}}",
        "### Още",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.t)).toEqual(["h2", "p", "ul", "ol", "quote", "image", "product", "h3"]);
    expect(blocks[1]).toEqual({
      t: "p",
      c: [
        { t: "text", v: "Малка снимка, която идва с " },
        { t: "strong", c: [{ t: "text", v: "албума" }] },
        { t: "text", v: "." },
      ],
    });
    expect(blocks[5]).toEqual({ t: "image", id: IMG, alt: "Биндер на бюро" });
    expect(articleSkus(blocks)).toEqual(["KUM-BINDER-1"]);
  });

  it("never produces HTML or unsafe links", () => {
    expect(parseArticle("<script>alert(1)</script>")).toEqual([
      { t: "p", c: [{ t: "text", v: "<script>alert(1)</script>" }] },
    ]);
    expect(parseInline("[тук](javascript:alert(1))").some((node) => node.t === "link")).toBe(false);
    expect(parseInline("[магазин](/bg/shop)")).toEqual([
      { t: "link", href: "/bg/shop", c: [{ t: "text", v: "магазин" }] },
    ]);
    expect(parseInline("[x](http://insecure.example)")).toEqual([{ t: "text", v: "x" }]);
  });
});

describe("slugs", () => {
  it("transliterates Bulgarian titles officially", () => {
    expect(slugify("Как да пазиш фотокарти")).toBe("kak-da-pazish-fotokarti");
    expect(slugify("Щастие и юли: България!")).toBe("shtastie-i-yuli-bulgaria");
    expect(slugify("What is a photocard?")).toBe("what-is-a-photocard");
  });
});

describe("checks before publishing", () => {
  const draft: ArticleDraft = {
    section: "magazine",
    title: { bg: "Заглавие", en: "Title" },
    lead: { bg: "Увод", en: "Lead" },
    body: { bg: "Текст", en: "Text" },
    slug: { bg: "zaglavie", en: "title" },
    coverImageId: null,
    coverAlt: { bg: "", en: "" },
  };

  it("needs both languages and valid slugs", () => {
    expect(articleProblems(draft)).toEqual([]);
    expect(
      articleProblems({ ...draft, title: { bg: "Заглавие", en: "" }, slug: { bg: "Bad Slug", en: "title" } }),
    ).toEqual([
      { code: "bad_slug", locale: "bg" },
      { code: "missing_title", locale: "en" },
    ]);
  });

  it("needs a description for every image and the cover", () => {
    expect(
      articleProblems({
        ...draft,
        body: { bg: `![](image:${IMG})`, en: "Text" },
        coverImageId: IMG,
        coverAlt: { bg: "Корица", en: "" },
      }),
    ).toEqual([
      { code: "image_alt", locale: "bg", detail: IMG },
      { code: "cover_alt", locale: "en" },
    ]);
  });

  it("keeps Chingu Desk free of pressure words and contact details", () => {
    const teen = { ...draft, section: "teen" as const };
    expect(articleProblems({ ...teen, body: { bg: "Побързай, последни бройки!", en: "Text" } })).toEqual([
      { code: "teen_pressure", locale: "bg", detail: "побързай" },
      { code: "teen_pressure", locale: "bg", detail: "последни бройки" },
    ]);
    expect(articleProblems({ ...teen, body: { bg: "Пиши ми на fan@example.com", en: "Text" } })).toEqual([
      { code: "teen_contact", locale: "bg", detail: "fan@example.com" },
    ]);
    expect(
      articleProblems({ ...teen, body: { bg: "Текст", en: "See [me](https://instagram.com/someone)" } }),
    ).toEqual([{ code: "teen_contact", locale: "en", detail: "https://instagram.com/someone" }]);
    // The same words are fine in the Magazine (the promo rules there are separate).
    expect(articleProblems({ ...draft, body: { bg: "Побързай", en: "Text" } })).toEqual([]);
  });

  it("is live only when published and its time has come", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    expect(articleLive({ status: "published", publishAt: new Date("2027-01-10T09:00:00Z") }, now)).toBe(true);
    expect(articleLive({ status: "published", publishAt: new Date("2027-01-11T09:00:00Z") }, now)).toBe(
      false,
    );
    expect(articleLive({ status: "draft", publishAt: new Date("2027-01-01T00:00:00Z") }, now)).toBe(false);
  });
});
