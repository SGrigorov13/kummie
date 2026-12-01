import { AdminTombolaList, IdParams, TombolaInput } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { ShopDeps } from "../shop/orders";
import {
  createTombola,
  drawTombola,
  forfeitWinner,
  listTombolas,
  TombolaError,
  updateTombola,
} from "../tombola/service";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });
const errors = { 404: ApiError, 409: ApiError };

/** Admin → Томбола (D-080, D-084): tombolas, the recorded draw and the winners. Admins only. */
export function tombolaAdminRoutes({ db, shop }: AdminDeps & { shop: ShopDeps }): FastifyPluginAsyncZod {
  const onlyAdmin = requireStaff(db, ["admin"]);
  const list = () => listTombolas(db);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof TombolaError)
        return reply
          .code(error.code === "not_found" ? 404 : 409)
          .send({ error: `tombola_${error.code}`, message: error.message });
      throw error;
    });

    app.get(
      "/admin-api/tombolas",
      { preHandler: onlyAdmin, schema: { response: { 200: AdminTombolaList } } },
      list,
    );

    app.post(
      "/admin-api/tombolas",
      { preHandler: onlyAdmin, schema: { body: TombolaInput, response: { 200: AdminTombolaList } } },
      async (request) => {
        const row = await createTombola(db, request.body);
        await audit(db, staffId(request), "tombola.created", "tombola", row.id);
        return list();
      },
    );

    app.put(
      "/admin-api/tombolas/:id",
      {
        preHandler: onlyAdmin,
        schema: { params: IdParams, body: TombolaInput, response: { 200: AdminTombolaList, ...errors } },
      },
      async (request) => {
        await updateTombola(db, request.params.id, request.body);
        await audit(db, staffId(request), "tombola.updated", "tombola", request.params.id);
        return list();
      },
    );

    app.post(
      "/admin-api/tombolas/:id/draw",
      { preHandler: onlyAdmin, schema: { params: IdParams, response: { 200: AdminTombolaList, ...errors } } },
      async (request) => {
        await drawTombola(db, request.params.id, staffId(request), shop.webUrl);
        shop.kick?.();
        await audit(db, staffId(request), "tombola.drawn", "tombola", request.params.id);
        return list();
      },
    );

    app.post(
      "/admin-api/tombolas/:id/winners/:winnerId/forfeit",
      {
        preHandler: onlyAdmin,
        schema: {
          params: z.object({ id: z.uuid(), winnerId: z.uuid() }),
          response: { 200: AdminTombolaList, ...errors },
        },
      },
      async (request) => {
        await forfeitWinner(db, request.params.id, request.params.winnerId, shop.webUrl);
        shop.kick?.();
        await audit(db, staffId(request), "tombola.forfeited", "tombola", request.params.id, {
          winnerId: request.params.winnerId,
        });
        return list();
      },
    );
  };
}
