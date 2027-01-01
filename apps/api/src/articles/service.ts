import { randomUUID } from "node:crypto";
import type {
  AdminArticle,
  AdminArticleList,
  ArticleInput,
  ArticleList,
  ArticleLookup,
  ArticleProduct,
  ArticleSummary,
  ArticleView,
  ProductImage,
} from "@kummie/contracts";
import {
  articleImageIds,
  articlePollIds,
  articleLive,
  articleProblems,
  articleSkus,
  parseArticle,
  TEEN_BYLINE,
  type ArticleProblem,
  type ArticleSection,
} from "@kummie/core";
import { t } from "@kummie/i18n";
import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { StorageAdapter } from "../adapters/storage";
import { supplierAvailable } from "../catalogue/availability";
import type { Database } from "../db/client";
import {
  articleImages,
  articleRedirects,
  articleRevisions,
  articles,
  productImages,
  products,
  variants,
} from "../db/schema";
import { existingPollIds } from "../interactive/service";
import { processProductImage, variantKey } from "../media/images";
import { productImageView, storedWidths } from "../media/urls";

export class ArticleError extends Error {
  constructor(
    readonly code: "not_found" | "has_problems" | "slug_taken",
    message: string,
    readonly problems: ArticleProblem[] = [],
  ) {
    super(message);
    this.name = "ArticleError";
  }
}

type Row = typeof articles.$inferSelect;
type ImageRow = typeof articleImages.$inferSelect;
type Locale = "bg" | "en";

export function byline(section: ArticleSection, locale: Locale): string {
  return section === "teen" ? TEEN_BYLINE : t(locale, "article.byline.magazine");
}

const imageView = (mediaBaseUrl: string, image: ImageRow, alt: { bg: string; en: string }): ProductImage =>
  productImageView(mediaBaseUrl, {
    path: image.path,
    width: image.width,
    height: image.height,
    altBg: alt.bg,
    altEn: alt.en,
  });

/** Live product data for the SKUs placed in an article (published products only). */
async function productsFor(db: Database, mediaBaseUrl: string, skus: readonly string[]) {
  const out: Record<string, ArticleProduct> = {};
  if (skus.length === 0) return out;
  const rows = await db
    .select({
      sku: variants.sku,
      version: variants.version,
      priceCents: variants.priceCents,
      active: variants.active,
      available: supplierAvailable(),
      productId: products.id,
      slug: products.slug,
      title: products.title,
      sourcing: products.sourcing,
      exchangeOnly: products.exchangeOnly,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(products.status, "published"),
        inArray(
          sql`upper(${variants.sku})`,
          skus.map((s) => s.toUpperCase()),
        ),
      ),
    );
  const firstImages = rows.length
    ? await db
        .selectDistinctOn([productImages.productId])
        .from(productImages)
        .where(
          inArray(
            productImages.productId,
            rows.map((r) => r.productId),
          ),
        )
        .orderBy(productImages.productId, asc(productImages.position))
    : [];
  for (const sku of skus) {
    const row = rows.find((r) => r.sku.toUpperCase() === sku.toUpperCase());
    if (!row) continue;
    const image = firstImages.find((i) => i.productId === row.productId);
    out[sku] = {
      sku,
      slug: row.slug,
      title: row.title,
      version: row.version,
      priceCents: row.priceCents,
      sourcing: row.sourcing,
      available: row.active && row.available,
      exchangeOnly: row.exchangeOnly,
      image: image ? productImageView(mediaBaseUrl, image, row.title) : null,
    };
  }
  return out;
}

async function imagesOf(db: Database, articleId: string) {
  return db
    .select()
    .from(articleImages)
    .where(eq(articleImages.articleId, articleId))
    .orderBy(asc(articleImages.createdAt));
}

async function coverOf(db: Database, mediaBaseUrl: string, row: Row): Promise<ProductImage | null> {
  if (!row.coverImageId) return null;
  const [image] = await db.select().from(articleImages).where(eq(articleImages.id, row.coverImageId));
  return image ? imageView(mediaBaseUrl, image, row.coverAlt) : null;
}

async function summary(
  db: Database,
  mediaBaseUrl: string,
  row: Row,
  locale: Locale,
): Promise<ArticleSummary> {
  return {
    id: row.id,
    section: row.section,
    slug: locale === "bg" ? row.slugBg : row.slugEn,
    title: row.title[locale],
    lead: row.lead[locale],
    byline: byline(row.section, locale),
    publishedAt: row.section === "teen" ? null : (row.publishAt?.toISOString() ?? null),
    cover: await coverOf(db, mediaBaseUrl, row),
  };
}

// ---------------------------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------------------------

const liveWhere = (section: ArticleSection, now: Date) =>
  and(eq(articles.section, section), eq(articles.status, "published"), lte(articles.publishAt, now));

export async function listArticles(
  db: Database,
  mediaBaseUrl: string,
  query: { section: ArticleSection; locale: Locale; limit: number; sku?: string | undefined },
  now = new Date(),
): Promise<ArticleList> {
  const rows = await db
    .select()
    .from(articles)
    .where(
      and(
        liveWhere(query.section, now),
        query.sku ? sql`${articles.skus} @> ${JSON.stringify([query.sku])}::jsonb` : undefined,
      ),
    )
    .orderBy(desc(articles.publishAt))
    .limit(query.limit);
  return { items: await Promise.all(rows.map((r) => summary(db, mediaBaseUrl, r, query.locale))) };
}

/**
 * An article by its address in either language. The other language's address and old addresses
 * answer with the current one, so links and language switching never break.
 */
export async function lookupArticle(
  db: Database,
  mediaBaseUrl: string,
  section: ArticleSection,
  slug: string,
  locale: Locale,
  now = new Date(),
): Promise<ArticleLookup> {
  let [row] = await db
    .select()
    .from(articles)
    .where(and(liveWhere(section, now), or(eq(articles.slugBg, slug), eq(articles.slugEn, slug))));
  if (!row) {
    const [moved] = await db
      .select({ article: articles })
      .from(articleRedirects)
      .innerJoin(articles, eq(articles.id, articleRedirects.articleId))
      .where(and(eq(articleRedirects.section, section), eq(articleRedirects.slug, slug)));
    if (!moved || !articleLive(moved.article, now)) return { article: null, redirectSlug: null };
    row = moved.article;
  }
  const current = locale === "bg" ? row.slugBg : row.slugEn;
  if (current !== slug) return { article: null, redirectSlug: current };
  return { article: await articleView(db, mediaBaseUrl, row, locale), redirectSlug: null };
}

async function articleView(
  db: Database,
  mediaBaseUrl: string,
  row: Row,
  locale: Locale,
): Promise<ArticleView> {
  const blocks = parseArticle(row.body[locale]);
  const stored = await imagesOf(db, row.id);
  const images: Record<string, ProductImage> = {};
  for (const block of blocks) {
    if (block.t !== "image") continue;
    const image = stored.find((i) => i.id === block.id);
    if (image) images[block.id] = imageView(mediaBaseUrl, image, { bg: block.alt, en: block.alt });
  }
  return {
    ...(await summary(db, mediaBaseUrl, row, locale)),
    slugs: { bg: row.slugBg, en: row.slugEn },
    body: row.body[locale],
    images,
    products: await productsFor(db, mediaBaseUrl, articleSkus(blocks)),
  };
}

// ---------------------------------------------------------------------------------------------
// Admin → Съдържание
// ---------------------------------------------------------------------------------------------

export async function listForStaff(db: Database, now = new Date()): Promise<AdminArticleList> {
  const rows = await db.select().from(articles).orderBy(desc(articles.updatedAt)).limit(200);
  return {
    items: rows.map((r) => ({
      id: r.id,
      section: r.section,
      title: r.title,
      status: r.status,
      publishAt: r.publishAt?.toISOString() ?? null,
      live: articleLive(r, now),
      review: r.review,
      updatedAt: r.updatedAt.toISOString(),
    })),
  };
}

async function load(db: Database, id: string) {
  const [row] = await db.select().from(articles).where(eq(articles.id, id));
  if (!row) throw new ArticleError("not_found", "No such article");
  return row;
}

/** Problems of a stored or edited article: the core checks plus images and SKUs that do not exist. */
async function problemsOf(
  db: Database,
  draft: Pick<Row, "section" | "title" | "lead" | "body" | "coverAlt" | "coverImageId"> & {
    slug: { bg: string; en: string };
  },
  articleId: string,
) {
  const problems = articleProblems({ ...draft, slug: draft.slug, coverImageId: draft.coverImageId });
  const known = new Set((await imagesOf(db, articleId)).map((i) => i.id));
  const blocks = [...parseArticle(draft.body.bg), ...parseArticle(draft.body.en)];
  const imageIds = [...articleImageIds(blocks), ...(draft.coverImageId ? [draft.coverImageId] : [])];
  for (const id of new Set(imageIds))
    if (!known.has(id)) problems.push({ code: "unknown_image", detail: id });
  const pollIds = articlePollIds(blocks);
  const polls = await existingPollIds(db, pollIds);
  for (const pollId of pollIds)
    if (!polls.has(pollId)) problems.push({ code: "unknown_poll", detail: pollId });
  const skus = articleSkus(blocks);
  if (skus.length) {
    const found = await db
      .select({ sku: sql<string>`upper(${variants.sku})` })
      .from(variants)
      .where(
        inArray(
          sql`upper(${variants.sku})`,
          skus.map((s) => s.toUpperCase()),
        ),
      );
    const have = new Set(found.map((f) => f.sku));
    for (const sku of skus)
      if (!have.has(sku.toUpperCase())) problems.push({ code: "unknown_sku", detail: sku });
  }
  return problems;
}

export async function articleForStaff(
  db: Database,
  storage: StorageAdapter,
  mediaBaseUrl: string,
  id: string,
  now = new Date(),
): Promise<AdminArticle> {
  const row = await load(db, id);
  const stored = await imagesOf(db, id);
  const blocks = [...parseArticle(row.body.bg), ...parseArticle(row.body.en)];
  return {
    id: row.id,
    section: row.section,
    title: row.title,
    lead: row.lead,
    body: row.body,
    slug: { bg: row.slugBg, en: row.slugEn },
    coverImageId: row.coverImageId,
    coverAlt: row.coverAlt,
    status: row.status,
    publishAt: row.publishAt?.toISOString() ?? null,
    live: articleLive(row, now),
    firstPublishedAt: row.firstPublishedAt?.toISOString() ?? null,
    byline: byline(row.section, "bg"),
    images: stored.map((image) => {
      const widths = storedWidths(image.width);
      const middle = widths.filter((w) => w <= 960).at(-1) ?? image.width;
      return {
        id: image.id,
        url: storage.publicUrl(variantKey(image.path, middle, "webp")),
        thumbUrl: storage.publicUrl(variantKey(image.path, widths[0] ?? image.width, "webp")),
        width: image.width,
        height: image.height,
      };
    }),
    problems: await problemsOf(db, { ...row, slug: { bg: row.slugBg, en: row.slugEn } }, id),
    products: await productsFor(db, mediaBaseUrl, articleSkus(blocks)),
    review: row.review,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createArticle(db: Database, section: ArticleSection, staffId: string | null) {
  const [row] = await db.insert(articles).values({ section, updatedBy: staffId }).returning();
  if (!row) throw new Error("article not created");
  return row;
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error as { code: unknown }).code === "23505";

/**
 * Saves the text. A live article must stay publishable (no half-finished text on the site); a
 * published article's old address keeps working (permanent redirect). Every save keeps a revision.
 */
export async function saveArticle(
  db: Database,
  id: string,
  input: ArticleInput,
  staffId: string | null,
  now = new Date(),
) {
  const row = await load(db, id);
  const next = {
    title: { bg: input.title.bg.trim(), en: input.title.en.trim() },
    lead: { bg: input.lead.bg.trim(), en: input.lead.en.trim() },
    body: input.body,
    slugBg: input.slug.bg.trim(),
    slugEn: input.slug.en.trim(),
    coverImageId: input.coverImageId,
    coverAlt: { bg: input.coverAlt.bg.trim(), en: input.coverAlt.en.trim() },
  };
  if (row.status === "published") {
    const problems = await problemsOf(
      db,
      { ...next, section: row.section, slug: { bg: next.slugBg, en: next.slugEn } },
      id,
    );
    if (problems.length)
      throw new ArticleError("has_problems", "A published article must stay complete", problems);
  }
  const blocks = [...parseArticle(next.body.bg), ...parseArticle(next.body.en)];
  try {
    await db.transaction(async (tx) => {
      await tx.insert(articleRevisions).values({
        articleId: id,
        staffId,
        snapshot: {
          title: row.title,
          lead: row.lead,
          body: row.body,
          slug: { bg: row.slugBg, en: row.slugEn },
          coverImageId: row.coverImageId,
          coverAlt: row.coverAlt,
        },
      });
      // The new addresses win over old redirects with the same text.
      const newSlugs = [next.slugBg, next.slugEn].filter(Boolean);
      if (newSlugs.length)
        await tx
          .delete(articleRedirects)
          .where(and(eq(articleRedirects.section, row.section), inArray(articleRedirects.slug, newSlugs)));
      if (row.firstPublishedAt) {
        for (const old of [row.slugBg, row.slugEn]) {
          if (!old || newSlugs.includes(old)) continue;
          await tx
            .insert(articleRedirects)
            .values({ section: row.section, slug: old, articleId: id })
            .onConflictDoUpdate({
              target: [articleRedirects.section, articleRedirects.slug],
              set: { articleId: id, createdAt: now },
            });
        }
      }
      await tx
        .update(articles)
        .set({ ...next, skus: articleSkus(blocks), updatedBy: staffId, updatedAt: now })
        .where(eq(articles.id, id));
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new ArticleError("slug_taken", "Another article already uses this address");
    throw error;
  }
}

/** Publishes now or at a set moment; only a complete article (both languages, all checks). */
export async function publishArticle(
  db: Database,
  id: string,
  publishAt: Date | null,
  staffId: string | null,
  now = new Date(),
) {
  const row = await load(db, id);
  const problems = await problemsOf(db, { ...row, slug: { bg: row.slugBg, en: row.slugEn } }, id);
  if (problems.length) throw new ArticleError("has_problems", "The article is not complete", problems);
  const at = publishAt ?? now;
  await db
    .update(articles)
    .set({
      status: "published",
      publishAt: at,
      firstPublishedAt: row.firstPublishedAt ?? at,
      review: null,
      updatedBy: staffId,
      updatedAt: now,
    })
    .where(eq(articles.id, id));
}

export async function unpublishArticle(db: Database, id: string, staffId: string | null, now = new Date()) {
  await load(db, id);
  await db
    .update(articles)
    .set({ status: "draft", updatedBy: staffId, updatedAt: now })
    .where(eq(articles.id, id));
}

/**
 * Sends the article back with a note on what to change; a published one comes off the site. An
 * untouched prepared draft stays recognisable, so a corrected file can still replace it (D-125).
 */
export async function returnArticle(
  db: Database,
  id: string,
  note: string,
  staffId: string | null,
  now = new Date(),
) {
  const row = await load(db, id);
  await db
    .update(articles)
    .set({
      review: { note, returnedAt: now.toISOString(), fixedAt: null },
      ...(row.status === "published" && { status: "draft" as const, updatedBy: staffId, updatedAt: now }),
    })
    .where(eq(articles.id, id));
}

/** The note has been dealt with: the article waits for another look. */
export async function articleFixed(db: Database, id: string, now = new Date()) {
  const { review } = await load(db, id);
  if (!review) return;
  await db
    .update(articles)
    .set({ review: { ...review, fixedAt: now.toISOString() } })
    .where(eq(articles.id, id));
}

/** A photo for the article: resized, AVIF + WebP, all metadata (EXIF, GPS) removed (D-061). */
export async function addArticleImage(db: Database, storage: StorageAdapter, id: string, bytes: Uint8Array) {
  await load(db, id);
  const processed = await processProductImage(bytes);
  const imageId = randomUUID();
  const path = `articles/${id}/${imageId}`;
  const written: string[] = [];
  try {
    for (const v of processed.variants) {
      const key = variantKey(path, v.width, v.format);
      await storage.put(key, v.body, `image/${v.format}`);
      written.push(key);
    }
    await db
      .insert(articleImages)
      .values({ id: imageId, articleId: id, path, width: processed.width, height: processed.height });
  } catch (error) {
    await Promise.all(written.map((key) => storage.delete(key).catch(() => undefined)));
    throw error;
  }
  return imageId;
}

/** Live articles that place a product of the group (for the group page, newest first). */
export async function articlesForGroup(
  db: Database,
  mediaBaseUrl: string,
  groupId: string,
  locale: Locale,
  now = new Date(),
): Promise<ArticleSummary[]> {
  const rows = await db
    .select()
    .from(articles)
    .where(
      and(
        eq(articles.status, "published"),
        lte(articles.publishAt, now),
        sql`exists (
          select 1 from jsonb_array_elements_text(${articles.skus}) as placed(sku)
          join ${variants} on upper(${variants.sku}) = upper(placed.sku)
          join ${products} on ${products.id} = ${variants.productId}
          where ${products.groupId} = ${groupId}
        )`,
      ),
    )
    .orderBy(desc(articles.publishAt))
    .limit(6);
  return Promise.all(rows.map((r) => summary(db, mediaBaseUrl, r, locale)));
}
