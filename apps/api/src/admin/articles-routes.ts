import {
  AdminArticle,
  AdminArticleList,
  ArticleInput,
  ArticlePublishInput,
  IdParams,
  NewArticleInput,
  ReturnInput,
} from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { StorageAdapter } from "../adapters/storage";
import { mediaBaseOf } from "../articles/routes";
import {
  addArticleImage,
  ArticleError,
  articleFixed,
  articleForStaff,
  createArticle,
  listForStaff,
  publishArticle,
  returnArticle,
  saveArticle,
  unpublishArticle,
} from "../articles/service";
import { ACCEPTED_TYPES, ImageRejectedError, MAX_UPLOAD_BYTES } from "../media/images";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() }).extend({
  problems: z
    .array(z.object({ code: z.string(), locale: z.string().optional(), detail: z.string().optional() }))
    .optional(),
});
const errors = { 404: ApiError, 409: ApiError, 415: ApiError, 422: ApiError };

/**
 * Admin → Съдържание (M4 part 1, D-087, D-088): KUMMIE Magazine and Chingu Desk articles in both
 * languages, photos, publishing now or later. Roles admin and content; every change is audited.
 */
export function articlesAdminRoutes(deps: AdminDeps & { storage: StorageAdapter }): FastifyPluginAsyncZod {
  const { db, storage } = deps;
  const canEdit = requireStaff(db, ["admin", "content"]);
  const mediaBaseUrl = mediaBaseOf(storage);
  const view = (id: string) => articleForStaff(db, storage, mediaBaseUrl, id);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.addContentTypeParser(
      [...ACCEPTED_TYPES],
      { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES },
      (_request, body, done) => done(null, body),
    );
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof ArticleError)
        return reply.code(error.code === "not_found" ? 404 : 409).send({
          error: `article_${error.code}`,
          message: error.message,
          ...(error.problems.length ? { problems: error.problems } : {}),
        });
      if (error instanceof ImageRejectedError)
        return reply.code(422).send({ error: `image_${error.reason}`, message: error.message });
      throw error;
    });

    app.get(
      "/admin-api/articles",
      { preHandler: canEdit, schema: { response: { 200: AdminArticleList } } },
      () => listForStaff(db),
    );

    app.post(
      "/admin-api/articles",
      { preHandler: canEdit, schema: { body: NewArticleInput, response: { 200: AdminArticle } } },
      async (request) => {
        const row = await createArticle(db, request.body.section, staffId(request));
        await audit(db, staffId(request), "article.created", "article", row.id, { section: row.section });
        return view(row.id);
      },
    );

    app.get(
      "/admin-api/articles/:id",
      { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminArticle, ...errors } } },
      (request) => view(request.params.id),
    );

    app.put(
      "/admin-api/articles/:id",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: ArticleInput, response: { 200: AdminArticle, ...errors } },
      },
      async (request) => {
        await saveArticle(db, request.params.id, request.body, staffId(request));
        await audit(db, staffId(request), "article.saved", "article", request.params.id);
        return view(request.params.id);
      },
    );

    app.post(
      "/admin-api/articles/:id/publish",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: ArticlePublishInput, response: { 200: AdminArticle, ...errors } },
      },
      async (request) => {
        const at = request.body.publishAt ? new Date(request.body.publishAt) : null;
        await publishArticle(db, request.params.id, at, staffId(request));
        await audit(db, staffId(request), "article.published", "article", request.params.id, {
          publishAt: request.body.publishAt,
        });
        return view(request.params.id);
      },
    );

    app.post(
      "/admin-api/articles/:id/unpublish",
      { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminArticle, ...errors } } },
      async (request) => {
        await unpublishArticle(db, request.params.id, staffId(request));
        await audit(db, staffId(request), "article.unpublished", "article", request.params.id);
        return view(request.params.id);
      },
    );

    app.post(
      "/admin-api/articles/:id/return",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: ReturnInput, response: { 200: AdminArticle, ...errors } },
      },
      async (request) => {
        await returnArticle(db, request.params.id, request.body.note, staffId(request));
        await audit(db, staffId(request), "article.returned", "article", request.params.id, {
          note: request.body.note,
        });
        return view(request.params.id);
      },
    );

    app.post(
      "/admin-api/articles/:id/fixed",
      { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminArticle, ...errors } } },
      async (request) => {
        await articleFixed(db, request.params.id);
        await audit(db, staffId(request), "article.fixed", "article", request.params.id);
        return view(request.params.id);
      },
    );

    app.post(
      "/admin-api/articles/:id/images",
      {
        preHandler: canEdit,
        bodyLimit: MAX_UPLOAD_BYTES,
        schema: { params: IdParams, response: { 200: AdminArticle, ...errors } },
      },
      async (request, reply) => {
        if (!Buffer.isBuffer(request.body))
          return reply
            .code(415)
            .send({ error: "unsupported_media_type", message: "Send a JPEG, PNG, WebP or AVIF file" });
        const imageId = await addArticleImage(db, storage, request.params.id, new Uint8Array(request.body));
        await audit(db, staffId(request), "article.image_added", "article", request.params.id, { imageId });
        return view(request.params.id);
      },
    );
  };
}
