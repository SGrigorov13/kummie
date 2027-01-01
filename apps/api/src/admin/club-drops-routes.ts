import { AdminClubDropList, ClubDropInput, ClubDropItemInput, IdParams } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  ClubDropError,
  createDrop,
  listDrops,
  removeDropItem,
  sendDropEmails,
  setDropItem,
} from "../club-drops/service";
import type { ShopDeps } from "../shop/orders";
import { isShopHidden, SHOP_HIDDEN } from "../shop/visibility";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });

/** Admin → Club Drop (D-080, D-081): events, their limited items and the e-mail to members. */
export function clubDropsRoutes({ db, shop }: AdminDeps & { shop: ShopDeps }): FastifyPluginAsyncZod {
  const onlyAdmin = requireStaff(db, ["admin"]);
  const list = () => listDrops(db, shop.webUrl);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof ClubDropError)
        return reply
          .code(error.code === "not_found" ? 404 : 409)
          .send({ error: error.code, message: error.message });
      throw error;
    });

    app.get(
      "/admin-api/club-drops",
      { preHandler: onlyAdmin, schema: { response: { 200: AdminClubDropList } } },
      list,
    );

    app.post(
      "/admin-api/club-drops",
      { preHandler: onlyAdmin, schema: { body: ClubDropInput, response: { 200: AdminClubDropList } } },
      async (request) => {
        const drop = await createDrop(db, request.body);
        await audit(db, staffId(request), "club_drop.created", "club_drop", drop.id);
        return list();
      },
    );

    app.put(
      "/admin-api/club-drops/:id/items",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: ClubDropItemInput,
          response: { 200: AdminClubDropList, 404: ApiError },
        },
      },
      async (request) => {
        await setDropItem(db, request.params.id, request.body);
        await audit(db, staffId(request), "club_drop.item", "club_drop", request.params.id, {
          ...request.body,
        });
        return list();
      },
    );

    app.delete(
      "/admin-api/club-drops/:id/items/:sku",
      {
        preHandler: onlyAdmin,
        schema: {
          params: z.object({ id: z.uuid(), sku: z.string().min(1).max(64) }),
          response: { 200: AdminClubDropList },
        },
      },
      async (request) => {
        await removeDropItem(db, request.params.id, request.params.sku);
        return list();
      },
    );

    app.post(
      "/admin-api/club-drops/:id/send",
      {
        preHandler: onlyAdmin,
        schema: { params: IdParams, response: { 200: AdminClubDropList, 404: ApiError, 409: ApiError } },
      },
      async (request, reply) => {
        // The link in the e-mail would lead nowhere while the shop is hidden (D-103).
        if (await isShopHidden(db)) return reply.code(409).send(SHOP_HIDDEN);
        const queued = await sendDropEmails(db, request.params.id, shop.webUrl);
        shop.kick?.();
        await audit(db, staffId(request), "club_drop.sent", "club_drop", request.params.id, { queued });
        return list();
      },
    );
  };
}
