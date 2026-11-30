import { AdminReferrerList, IdParams } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { listReferrers, setReferralActive } from "../referrals/service";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });

/** Admin → Покани (D-078): who invites whom, to spot abuse; a code can be stopped. Role admin. */
export function referralsRoutes({ db }: AdminDeps): FastifyPluginAsyncZod {
  const onlyAdmin = requireStaff(db, ["admin"]);
  return async (app) => {
    app.get(
      "/admin-api/referrals",
      { preHandler: onlyAdmin, schema: { response: { 200: AdminReferrerList } } },
      async () => listReferrers(db),
    );

    app.put(
      "/admin-api/referrals/:id",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: z.object({ active: z.boolean() }),
          response: { 200: AdminReferrerList, 404: ApiError },
        },
      },
      async (request, reply) => {
        if (!(await setReferralActive(db, request.params.id, request.body.active)))
          return reply.code(404).send({ error: "not_found", message: "No such code" });
        await audit(db, request.staff?.id ?? null, "referral.active", "customer", request.params.id, {
          active: request.body.active,
        });
        return listReferrers(db);
      },
    );
  };
}
