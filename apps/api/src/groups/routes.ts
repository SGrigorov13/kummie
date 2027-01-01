import { ComebackList, GroupPage, ContentLocale } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { StorageAdapter } from "../adapters/storage";
import { mediaBaseOf } from "../articles/routes";
import type { Database } from "../db/client";
import { groupPage, listComebacks } from "./service";

const ApiError = z.object({ error: z.string(), message: z.string() });
const Locale = ContentLocale.default("bg");

/** Group pages and the comeback calendar for readers (M4 part 2). */
export function groupRoutes({
  db,
  storage,
}: {
  db: Database;
  storage: StorageAdapter;
}): FastifyPluginAsyncZod {
  const mediaBaseUrl = mediaBaseOf(storage);
  return async (app) => {
    app.get(
      "/groups/:id",
      {
        schema: {
          params: z.object({ id: z.string().regex(/^[a-z0-9-]{1,80}$/) }),
          querystring: z.object({ locale: Locale }),
          response: { 200: GroupPage, 404: ApiError },
        },
      },
      async (request, reply) => {
        const page = await groupPage(db, mediaBaseUrl, request.params.id, request.query.locale);
        if (!page) return reply.code(404).send({ error: "not_found", message: "No such group page" });
        return page;
      },
    );

    app.get(
      "/comebacks",
      {
        schema: {
          querystring: z.object({ locale: Locale, past: z.enum(["1"]).optional() }),
          response: { 200: ComebackList },
        },
      },
      async (request) =>
        listComebacks(db, { locale: request.query.locale, past: request.query.past === "1" }),
    );
  };
}
