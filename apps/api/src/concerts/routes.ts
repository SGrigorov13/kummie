import { ConcertList, TourPage } from "@kummie/contracts";
import { LOCALES } from "@kummie/i18n";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../db/client";
import { concertFile, listConcerts, tourPage } from "./service";

const ApiError = z.object({ error: z.string(), message: z.string() });
const missing = { error: "not_found", message: "No such concert" };

/** Concerts and tours for readers (D14): published ones only. */
export function concertRoutes({ db, webUrl }: { db: Database; webUrl: string }): FastifyPluginAsyncZod {
  return async (app) => {
    app.get(
      "/concerts",
      {
        schema: { querystring: z.object({ past: z.enum(["1"]).optional() }), response: { 200: ConcertList } },
      },
      async (request) => ({ items: await listConcerts(db, { past: request.query.past === "1" }) }),
    );
    app.get(
      "/concerts/:slug",
      {
        schema: {
          params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }),
          response: { 200: TourPage, 404: ApiError },
        },
      },
      async (request, reply) => (await tourPage(db, request.params.slug)) ?? reply.code(404).send(missing),
    );
    app.get(
      "/concerts/dates/:id/calendar.ics",
      {
        schema: {
          params: z.object({ id: z.uuid() }),
          querystring: z.object({ locale: z.enum(LOCALES).default("bg") }),
        },
      },
      async (request, reply) => {
        const file = await concertFile(db, request.params.id, request.query.locale, webUrl);
        if (!file) return reply.code(404).send(missing);
        return reply
          .header("content-type", "text/calendar; charset=utf-8")
          .header("content-disposition", 'attachment; filename="kummie-concert.ics"')
          .send(file);
      },
    );
  };
}
