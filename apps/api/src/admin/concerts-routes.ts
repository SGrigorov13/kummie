import { AdminTour, AdminTourList, IdParams, ReturnInput, TourInput } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createTour,
  publishTour,
  saveTour,
  submitTour,
  TourError,
  toursForStaff,
  withdrawTour,
} from "../concerts/service";
import type { ShopDeps } from "../shop/orders";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({
  error: z.string(),
  message: z.string(),
  problems: AdminTour.shape.problems.optional(),
});
const schema = {
  params: IdParams,
  response: { 200: AdminTour, 403: ApiError, 404: ApiError, 409: ApiError },
};
const STATUS = { not_found: 404, has_problems: 409, admin_only: 403 } as const;

/**
 * Admin → Концерти (D14, D-129): admin and content prepare tours and send them for checking; only
 * an admin publishes, returns or changes what is already on the site.
 */
export function concertsAdminRoutes({ db, shop }: AdminDeps & { shop: ShopDeps }): FastifyPluginAsyncZod {
  const canEdit = requireStaff(db, ["admin", "content"]);
  const canPublish = requireStaff(db, ["admin"]);

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof TourError)
        return reply.code(STATUS[error.code]).send({
          error: `tour_${error.code}`,
          message: error.message,
          ...(error.problems.length ? { problems: error.problems } : {}),
        });
      throw error;
    });

    app.get("/admin-api/tours", { preHandler: canEdit, schema: { response: { 200: AdminTourList } } }, () =>
      toursForStaff(db),
    );
    app.post(
      "/admin-api/tours",
      { preHandler: canEdit, schema: { body: TourInput, response: schema.response } },
      async (request) => {
        const tour = await createTour(db, request.body, request.staff);
        await audit(db, request.staff?.id ?? null, "tour.created", "tour", tour.id);
        return tour;
      },
    );
    app.put(
      "/admin-api/tours/:id",
      { preHandler: canEdit, schema: { ...schema, body: TourInput } },
      async (request) => {
        const tour = await saveTour(db, request.params.id, request.body, request.staff, shop.webUrl);
        shop.kick?.();
        await audit(db, request.staff?.id ?? null, "tour.saved", "tour", tour.id, {
          corrections: tour.corrections,
        });
        return tour;
      },
    );
    app.post("/admin-api/tours/:id/submit", { preHandler: canEdit, schema }, async (request) => {
      const tour = await submitTour(db, request.params.id);
      await audit(db, request.staff?.id ?? null, "tour.submitted", "tour", tour.id);
      return tour;
    });
    app.post("/admin-api/tours/:id/publish", { preHandler: canPublish, schema }, async (request) => {
      const tour = await publishTour(db, request.params.id, request.staff, shop.webUrl);
      shop.kick?.();
      await audit(db, request.staff?.id ?? null, "tour.published", "tour", tour.id, {
        followers: tour.followers,
      });
      return tour;
    });
    app.post("/admin-api/tours/:id/unpublish", { preHandler: canPublish, schema }, async (request) => {
      const tour = await withdrawTour(db, request.params.id, null);
      await audit(db, request.staff?.id ?? null, "tour.unpublished", "tour", tour.id);
      return tour;
    });
    app.post(
      "/admin-api/tours/:id/return",
      { preHandler: canPublish, schema: { ...schema, body: ReturnInput } },
      async (request) => {
        const tour = await withdrawTour(db, request.params.id, request.body.note);
        await audit(db, request.staff?.id ?? null, "tour.returned", "tour", tour.id, {
          note: request.body.note,
        });
        return tour;
      },
    );
  };
}
