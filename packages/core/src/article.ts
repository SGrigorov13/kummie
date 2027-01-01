/**
 * KUMMIE Magazine and Chingu Desk (Teen) articles (M4 part 1, D-087, D-088). Pure functions:
 * a small, safe Markdown subset (no HTML at all), Latin slugs from Bulgarian titles, and the checks
 * an article must pass before it is published — both languages, image descriptions, and for
 * Chingu Desk no pressure words and nothing that identifies or contacts the young contributor.
 */
import type { ContentLocale } from "./types";

export type ArticleSection = "magazine" | "teen";
type Localized = { bg: string; en: string };

/** Teen articles are signed only with the section's editorial voice (D-088). */
export const TEEN_BYLINE = "Chingu Desk";

// ---------- Markdown subset ----------

export type Inline =
  | { t: "text"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "link"; href: string; c: Inline[] };

export type Block =
  | { t: "h2"; c: Inline[] }
  | { t: "h3"; c: Inline[] }
  | { t: "p"; c: Inline[] }
  | { t: "quote"; c: Inline[] }
  | { t: "ul"; items: Inline[][] }
  | { t: "ol"; items: Inline[][] }
  /** An image uploaded to the article: `![description](image:<id>)` on its own line. */
  | { t: "image"; id: string; alt: string }
  /** A product from the shop: `{{product:SKU}}` on its own line (live price and availability). */
  | { t: "product"; sku: string }
  /** A Magazine poll: `{{poll:<id>}}` on its own line (never on Chingu Desk, D-087). */
  | { t: "poll"; id: string };

const IMAGE_LINE = /^!\[([^\]]*)\]\(image:([0-9a-f-]{36})\)$/i;
const PRODUCT_LINE = /^\{\{product:([A-Za-z0-9._-]{1,64})\}\}$/;
const POLL_LINE = /^\{\{poll:([0-9a-f-]{36})\}\}$/i;
/** Links may go to our own pages ("/…") or to https sites; anything else stays plain text. */
const SAFE_HREF = /^(https:\/\/[^\s<>"]+|\/[^\s<>"]*)$/;

/** Inline marks: **bold**, *italic* or _italic_, [text](link). Unclosed marks stay as text. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push({ t: "text", v: plain });
    plain = "";
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith("**")) {
      const end = text.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: "strong", c: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    const ch = text[i] ?? "";
    if (ch === "*" || ch === "_") {
      const end = text.indexOf(ch, i + 1);
      if (end > i + 1 && text[i + 1] !== " ") {
        flush();
        out.push({ t: "em", c: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    if (ch === "[") {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
      if (link) {
        flush();
        const label = parseInline(link[1] ?? "");
        const href = link[2] ?? "";
        if (SAFE_HREF.test(href)) out.push({ t: "link", href, c: label });
        else out.push(...label);
        i += link[0].length;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * Parses an article body. Blank lines separate blocks; lines of one paragraph are joined. There is
 * no HTML: anything that looks like a tag is shown as text, so nothing can run in a reader's browser.
 */
export function parseArticle(markdown: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;
  let quote: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ t: "p", c: parseInline(para.join(" ")) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ t: list.kind, items: list.items.map(parseInline) });
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) blocks.push({ t: "quote", c: parseInline(quote.join(" ")) });
    quote = [];
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
  };

  for (const raw of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flushAll();
      continue;
    }
    const image = IMAGE_LINE.exec(line);
    const product = PRODUCT_LINE.exec(line);
    const poll = POLL_LINE.exec(line);
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    const quoted = /^>\s?(.*)$/.exec(line);
    if (image) {
      flushAll();
      blocks.push({ t: "image", alt: (image[1] ?? "").trim(), id: (image[2] ?? "").toLowerCase() });
    } else if (poll) {
      flushAll();
      blocks.push({ t: "poll", id: (poll[1] ?? "").toLowerCase() });
    } else if (product) {
      flushAll();
      blocks.push({ t: "product", sku: product[1] ?? "" });
    } else if (heading) {
      flushAll();
      // "#" is the article title already: "#" and "##" are section headings, "###" sub-headings.
      blocks.push({ t: (heading[1] ?? "").length === 3 ? "h3" : "h2", c: parseInline(heading[2] ?? "") });
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      flushPara();
      flushQuote();
      if (list && list.kind !== kind) flushList();
      if (!list) list = { kind, items: [] };
      list.items.push((bullet ?? numbered)?.[1] ?? "");
    } else if (quoted) {
      flushPara();
      flushList();
      quote.push(quoted[1] ?? "");
    } else {
      flushList();
      flushQuote();
      para.push(line);
    }
  }
  flushAll();
  return blocks;
}

/** The plain text of inline content (for checks and descriptions). */
export function inlineText(content: readonly Inline[]): string {
  return content.map((node) => (node.t === "text" ? node.v : inlineText(node.c))).join("");
}

/** Every link in a body (for checks). */
function linksOf(blocks: readonly Block[]): string[] {
  const hrefs: string[] = [];
  const walk = (content: readonly Inline[]) => {
    for (const node of content) {
      if (node.t === "link") hrefs.push(node.href);
      if (node.t !== "text") walk(node.c);
    }
  };
  for (const block of blocks) {
    if (block.t === "ul" || block.t === "ol") block.items.forEach(walk);
    else if (block.t !== "image" && block.t !== "product" && block.t !== "poll") walk(block.c);
  }
  return hrefs;
}

/** The text of a body: what a reader reads (for checks). */
export function bodyText(blocks: readonly Block[]): string {
  return blocks
    .map((block) =>
      block.t === "ul" || block.t === "ol"
        ? block.items.map(inlineText).join("\n")
        : block.t === "image"
          ? block.alt
          : block.t === "product" || block.t === "poll"
            ? ""
            : inlineText(block.c),
    )
    .join("\n");
}

/** Product SKUs placed in a body (both languages are read by the caller). */
export function articleSkus(blocks: readonly Block[]): string[] {
  return [...new Set(blocks.flatMap((b) => (b.t === "product" ? [b.sku] : [])))];
}

export function articleImageIds(blocks: readonly Block[]): string[] {
  return [...new Set(blocks.flatMap((b) => (b.t === "image" ? [b.id] : [])))];
}

// ---------- Slugs ----------

/** Official Bulgarian transliteration (Закон за транслитерацията), lower case. */
const BG_LATIN: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sht",
  ъ: "a",
  ь: "y",
  ю: "yu",
  я: "ya",
};

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 80;

/** "Как да пазиш фотокарти" → "kak-da-pazish-fotokarti"; "ия" at a word's end → "ia". */
export function slugify(title: string): string {
  const latin = title
    .toLowerCase()
    // The law's own exception: "България" is "Bulgaria".
    .replace(/българ/g, "bulgar")
    .replace(/ия(?=$|[^а-я])/g, "ia")
    .replace(/[а-я]/g, (ch) => BG_LATIN[ch] ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  const slug = latin.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, SLUG_MAX).replace(/-+$/, "");
}

// ---------- Checks before publishing ----------

/**
 * Pressure wording that must not appear on Chingu Desk (CLAUDE.md, brand handoff): checked as
 * whole words, ignoring case.
 */
export const PRESSURE_WORDS: readonly string[] = [
  "побързай",
  "побързайте",
  "последен шанс",
  "последни бройки",
  "последна бройка",
  "само днес",
  "само сега",
  "изчерпва се",
  "не изпускай",
  "не пропускай",
  "остават само",
  "обратно броене",
  "купи сега",
  "hurry",
  "last chance",
  "last units",
  "only today",
  "selling out",
  "sold out soon",
  "don't miss",
  "dont miss",
  "act now",
  "buy now",
  "limited time",
  "countdown",
];

const SOCIAL_HOSTS =
  /(instagram\.com|tiktok\.com|facebook\.com|fb\.com|snapchat\.com|x\.com|twitter\.com|discord\.(gg|com)|t\.me|telegram\.me|youtube\.com|threads\.net|whatsapp\.com|viber\.com)/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(\+?\d[\d\s/-]{7,}\d)/;
const HANDLE = /(^|\s)@[A-Za-z0-9_.]{3,}/;

export type ArticleProblem = {
  code:
    | "missing_title"
    | "missing_lead"
    | "missing_body"
    | "missing_slug"
    | "bad_slug"
    | "image_alt"
    | "cover_alt"
    | "unknown_image"
    | "unknown_sku"
    | "teen_pressure"
    | "teen_contact"
    | "teen_interactive"
    | "unknown_poll";
  locale?: ContentLocale;
  /** The word, SKU or image the problem is about. */
  detail?: string;
};

export type ArticleDraft = {
  section: ArticleSection;
  title: Localized;
  lead: Localized;
  body: Localized;
  slug: Localized;
  coverImageId: string | null;
  coverAlt: Localized;
};

function containsWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "iu").test(text);
}

/**
 * What stops an article from being published (D-087, D-088): both languages complete, valid
 * slugs, a description for every image; Chingu Desk also without pressure words and without any
 * contact detail, handle or social link. Unknown images and SKUs are added by the caller, which
 * knows what exists.
 */
export function articleProblems(draft: ArticleDraft): ArticleProblem[] {
  const problems: ArticleProblem[] = [];
  for (const locale of ["bg", "en"] as const) {
    if (!draft.title[locale].trim()) problems.push({ code: "missing_title", locale });
    if (!draft.lead[locale].trim()) problems.push({ code: "missing_lead", locale });
    if (!draft.body[locale].trim()) problems.push({ code: "missing_body", locale });
    const slug = draft.slug[locale];
    if (!slug) problems.push({ code: "missing_slug", locale });
    else if (!SLUG_PATTERN.test(slug) || slug.length > SLUG_MAX) problems.push({ code: "bad_slug", locale });
    if (draft.coverImageId && !draft.coverAlt[locale].trim()) problems.push({ code: "cover_alt", locale });
    const blocks = parseArticle(draft.body[locale]);
    for (const block of blocks)
      if (block.t === "image" && !block.alt) problems.push({ code: "image_alt", locale, detail: block.id });

    if (draft.section === "teen") {
      // Polls and quizzes never appear on Chingu Desk (D-087).
      if (blocks.some((b) => b.t === "poll")) problems.push({ code: "teen_interactive", locale });
      const text = [draft.title[locale], draft.lead[locale], bodyText(blocks), draft.coverAlt[locale]].join(
        "\n",
      );
      for (const word of PRESSURE_WORDS)
        if (containsWord(text, word)) problems.push({ code: "teen_pressure", locale, detail: word });
      const contact =
        EMAIL.exec(text)?.[0] ??
        PHONE.exec(text)?.[0] ??
        HANDLE.exec(text)?.[0]?.trim() ??
        linksOf(blocks).find((href) => SOCIAL_HOSTS.test(href));
      if (contact) problems.push({ code: "teen_contact", locale, detail: contact });
    }
  }
  return problems;
}

/** Published for readers: published status and the publish time has come. */
export function articleLive(article: { status: string; publishAt: Date | null }, now: Date): boolean {
  return (
    article.status === "published" && !!article.publishAt && article.publishAt.getTime() <= now.getTime()
  );
}

export function articlePollIds(blocks: readonly Block[]): string[] {
  return [...new Set(blocks.flatMap((b) => (b.t === "poll" ? [b.id] : [])))];
}
