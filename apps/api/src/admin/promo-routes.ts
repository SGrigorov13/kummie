import { AdminPromoCodeList, IdParams, PromoCodeInput, PromoCodeUpdate } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { createPromoCode, listPromoCodes, PromoError, updatePromoCode } from "../promo/service";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });

/** Admin → Промо кодове (D-080, D-085): campaign codes, their uses, stopping a code. Admins only. */
export function promoAdminRoutes({ db }: AdminDeps): FastifyPluginAsyncZod {
  const onlyAdmin = requireStaff(db, ["admin"]);
  const list = () => listPromoCodes(db);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof PromoError)
        return reply
          .code(error.code === "not_found" ? 404 : 409)
          .send({ error: `promo_${error.code}`, message: error.message });
      throw error;
    });

    app.get(
      "/admin-api/promo-codes",
      { preHandler: onlyAdmin, schema: { response: { 200: AdminPromoCodeList } } },
      list,
    );

    app.post(
      "/admin-api/promo-codes",
      {
        preHandler: onlyAdmin,
        schema: { body: PromoCodeInput, response: { 200: AdminPromoCodeList, 409: ApiError } },
      },
      async (request) => {
        const row = await createPromoCode(db, request.body);
        await audit(db, staffId(request), "promo.created", "promo_code", row.id, {
          code: row.code,
          kind: row.kind,
        });
        return list();
      },
    );

    app.put(
      "/admin-api/promo-codes/:id",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: PromoCodeUpdate,
          response: { 200: AdminPromoCodeList, 404: ApiError },
        },
      },
      async (request) => {
        await updatePromoCode(db, request.params.id, request.body);
        await audit(db, staffId(request), "promo.updated", "promo_code", request.params.id, {
          ...request.body,
        });
        return list();
      },
    );
  };
}
