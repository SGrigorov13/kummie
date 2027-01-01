import { ArticleList, ArticleLookup, ArticleSection, ContentLocale } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { StorageAdapter } from "../adapters/storage";
import type { Database } from "../db/client";
import { isShopHidden } from "../shop/visibility";
import { listArticles, lookupArticle } from "./service";

const ApiError = z.object({ error: z.string(), message: z.string() });
const Locale = ContentLocale.default("bg");

/** The base address of stored photos (the same server that serves product photos). */
export const mediaBaseOf = (storage: StorageAdapter) => storage.publicUrl("").replace(/\/$/, "");

/** KUMMIE Magazine and Chingu Desk for readers (M4 part 1): published articles only. */
export function articleRoutes({
  db,
  storage,
}: {
  db: Database;
  storage: StorageAdapter;
}): FastifyPluginAsyncZod {
  const mediaBaseUrl = mediaBaseOf(storage);
  return async (app) => {
    app.get(
      "/articles",
      {
        schema: {
          querystring: z.object({
            section: ArticleSection,
            locale: Locale,
            limit: z.coerce.number().int().min(1).max(50).default(20),
            sku: z.string().max(64).optional(),
          }),
          response: { 200: ArticleList },
        },
      },
      async (request) => listArticles(db, mediaBaseUrl, request.query),
    );

    app.get(
      "/articles/:section/:slug",
      {
        schema: {
          params: z.object({ section: ArticleSection, slug: z.string().min(1).max(120) }),
          querystring: z.object({ locale: Locale }),
          response: { 200: ArticleLookup, 404: ApiError },
        },
      },
      async (request, reply) => {
        const found = await lookupArticle(
          db,
          mediaBaseUrl,
          request.params.section,
          request.params.slug,
          request.query.locale,
        );
        if (!found.article && !found.redirectSlug)
          return reply.code(404).send({ error: "not_found", message: "No such article" });
        // A hidden shop shows no products or prices inside articles either (D-103).
        if (found.article && (await isShopHidden(db)))
          return { ...found, article: { ...found.article, products: {} } };
        return found;
      },
    );
  };
}
