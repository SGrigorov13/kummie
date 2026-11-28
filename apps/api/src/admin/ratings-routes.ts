import { IdParams, RatingHandledInput, RatingList } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { listRatings, markRatingHandled, RatingError } from "../ratings/service";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });

/** Admin → Оценки (D-072): every rating with the summary; low ones are marked as handled. */
export function ratingsRoutes({ db }: AdminDeps): FastifyPluginAsyncZod {
  const onlyAdmin = requireStaff(db, ["admin"]);
  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof RatingError)
        return reply
          .code(error.code === "not_found" ? 404 : 409)
          .send({ error: error.code, message: error.message });
      throw error;
    });

    app.get(
      "/admin-api/ratings",
      {
        preHandler: onlyAdmin,
        schema: {
          querystring: z.object({ low: z.enum(["1", "0"]).optional() }),
          response: { 200: RatingList },
        },
      },
      async (request) => listRatings(db, request.query.low === "1"),
    );

    app.post(
      "/admin-api/ratings/:id/handled",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: RatingHandledInput,
          response: { 200: RatingList, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        const staffId = request.staff?.id ?? null;
        await markRatingHandled(db, request.params.id, request.body.note, `staff:${staffId ?? "unknown"}`);
        await audit(db, staffId, "rating.handled", "rating", request.params.id);
        return listRatings(db, false);
      },
    );
  };
}
