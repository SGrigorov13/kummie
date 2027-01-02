import { z } from "zod";
import { Review } from "./review";
import { ContentLocale, Localized, ProductImage, Sourcing } from "./catalogue";

export const ArticleSection = z.enum(["magazine", "teen"]);
export type ArticleSection = z.infer<typeof ArticleSection>;

/** A product placed in an article: live data from the shop, never invented (CLAUDE.md). */
export const ArticleProduct = z.object({
  sku: z.string(),
  slug: z.string(),
  title: z.string(),
  version: z.string(),
  priceCents: z.number().int(),
  sourcing: Sourcing,
  available: z.boolean(),
  /** Exclusive Exchange: shown and bought only in Kummies (D-080). */
  exchangeOnly: z.boolean(),
  image: ProductImage.nullable(),
});
export type ArticleProduct = z.infer<typeof ArticleProduct>;

export const ArticleSummary = z.object({
  id: z.string(),
  section: ArticleSection,
  /** The address in the language asked for. */
  slug: z.string(),
  title: z.string(),
  lead: z.string(),
  byline: z.string(),
  /** Not shown for Chingu Desk (no schedule of the young contributor, brand rule). */
  publishedAt: z.string().nullable(),
  cover: ProductImage.nullable(),
});
export type ArticleSummary = z.infer<typeof ArticleSummary>;
export const ArticleList = z.object({ items: z.array(ArticleSummary) });
export type ArticleList = z.infer<typeof ArticleList>;

/** An article for reading: the Markdown body (parsed by `@kummie/core`), its images and products. */
export const ArticleView = ArticleSummary.extend({
  slugs: Localized,
  body: z.string(),
  images: z.record(z.string(), ProductImage),
  products: z.record(z.string(), ArticleProduct),
});
export type ArticleView = z.infer<typeof ArticleView>;

/** By address: the article, or the current address of an old or other-language one. */
export const ArticleLookup = z.object({
  article: ArticleView.nullable(),
  redirectSlug: z.string().nullable(),
});
export type ArticleLookup = z.infer<typeof ArticleLookup>;

// ---------- Admin ----------

export const ArticleProblem = z.object({
  code: z.string(),
  locale: ContentLocale.optional(),
  detail: z.string().optional(),
});

export const AdminArticleSummary = z.object({
  id: z.string(),
  section: ArticleSection,
  title: Localized,
  status: z.enum(["draft", "published"]),
  publishAt: z.string().nullable(),
  live: z.boolean(),
  review: Review.nullable(),
  updatedAt: z.string(),
});
export const AdminArticleList = z.object({ items: z.array(AdminArticleSummary) });
export type AdminArticleList = z.infer<typeof AdminArticleList>;

export const AdminArticleImage = z.object({
  id: z.string(),
  url: z.string(),
  thumbUrl: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});

export const AdminArticle = z.object({
  id: z.string(),
  section: ArticleSection,
  title: Localized,
  lead: Localized,
  body: Localized,
  slug: Localized,
  coverImageId: z.string().nullable(),
  coverAlt: Localized,
  status: z.enum(["draft", "published"]),
  publishAt: z.string().nullable(),
  live: z.boolean(),
  firstPublishedAt: z.string().nullable(),
  byline: z.string(),
  images: z.array(AdminArticleImage),
  /** What still stops publishing (empty: ready). */
  problems: z.array(ArticleProblem),
  products: z.record(z.string(), ArticleProduct),
  review: Review.nullable(),
  updatedAt: z.string(),
});
export type AdminArticle = z.infer<typeof AdminArticle>;

const text = (max: number) => z.string().max(max);
const LocalizedText = (max: number) => z.object({ bg: text(max), en: text(max) });

export const ArticleInput = z.object({
  title: LocalizedText(200),
  lead: LocalizedText(600),
  body: LocalizedText(100_000),
  slug: LocalizedText(80),
  coverImageId: z.uuid().nullable(),
  coverAlt: LocalizedText(300),
});
export type ArticleInput = z.infer<typeof ArticleInput>;

export const NewArticleInput = z.object({ section: ArticleSection });
/** Publish now (null) or at a set moment. */
export const ArticlePublishInput = z.object({ publishAt: z.iso.datetime({ offset: true }).nullable() });
