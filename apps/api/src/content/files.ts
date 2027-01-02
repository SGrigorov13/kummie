import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ArticleInput, ArticleSection, GroupInput, TourInput } from "@kummie/contracts";
import { z } from "zod";

/**
 * Content prepared in the repository (task D11): `content/articles/*.md` and `content/groups.json`;
 * tours in Europe (task D15): `content/tours.json`.
 * An article file has a front matter block, the Bulgarian text, a line `<!-- en -->` and the English text.
 */
export type PreparedArticle = { key: string; section: ArticleSection; input: ArticleInput };

const EN_MARK = "\n<!-- en -->\n";

const FrontMatter = z.strictObject({
  section: ArticleSection,
  slugBg: z.string(),
  slugEn: z.string(),
  titleBg: z.string(),
  titleEn: z.string(),
  leadBg: z.string(),
  leadEn: z.string(),
});

export function parseArticleFile(key: string, source: string): PreparedArticle {
  const text = source.replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  const [bg, en, ...rest] = (match?.[2] ?? "").split(EN_MARK);
  if (!match || bg === undefined || en === undefined || rest.length)
    throw new Error(`content/articles/${key}.md: expected front matter, text, "<!-- en -->", text`);
  const meta = FrontMatter.parse(
    Object.fromEntries(
      (match[1] ?? "").split("\n").map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
      }),
    ),
  );
  return {
    key,
    section: meta.section,
    input: ArticleInput.parse({
      title: { bg: meta.titleBg, en: meta.titleEn },
      lead: { bg: meta.leadBg, en: meta.leadEn },
      slug: { bg: meta.slugBg, en: meta.slugEn },
      body: { bg: bg.trim(), en: en.trim() },
      coverImageId: null,
      coverAlt: { bg: "", en: "" },
    }),
  };
}

/** Facts of a group; `source` and `note` are for the person who checks them and never leave the repository. */
const PreparedGroup = GroupInput.omit({ name: true, aka: true, generation: true, checked: true }).extend({
  id: z.string(),
  source: z.url(),
  note: z.string(),
});
export type PreparedGroup = z.infer<typeof PreparedGroup>;

/** A tour with its dates. `key` never changes: it is how the import finds its own draft again. */
const PreparedTour = z.strictObject({ key: z.string().min(1), note: z.string(), input: TourInput.strict() });
export type PreparedTour = z.infer<typeof PreparedTour>;

export async function readContent(dir: string) {
  const names = (await readdir(join(dir, "articles"))).filter((name) => name.endsWith(".md")).toSorted();
  const articles = await Promise.all(
    names.map(async (name) =>
      parseArticleFile(name.slice(0, -3), await readFile(join(dir, "articles", name), "utf8")),
    ),
  );
  const groups = z.array(PreparedGroup).parse(JSON.parse(await readFile(join(dir, "groups.json"), "utf8")));
  const tours = z.array(PreparedTour).parse(JSON.parse(await readFile(join(dir, "tours.json"), "utf8")));
  return { articles, groups, tours };
}
export type Content = Awaited<ReturnType<typeof readContent>>;
