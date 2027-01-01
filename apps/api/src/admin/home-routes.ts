import { AdminHome, HomeSettingsInput } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { StorageAdapter } from "../adapters/storage";
import { mediaBaseOf } from "../articles/routes";
import { homeForStaff, saveHome, setReferralPhoto } from "../home/service";
import { ACCEPTED_TYPES, ImageRejectedError, MAX_UPLOAD_BYTES } from "../media/images";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });

/**
 * Admin → Начална страница (D17, roles admin and content): the pinned KUMMIE Pick and event, the
 * products of "Нови и предзаказ", and the text and photo of the "Доведи приятел" card.
 */
export function homeAdminRoutes(deps: AdminDeps & { storage: StorageAdapter }): FastifyPluginAsyncZod {
  const { db, storage } = deps;
  const canEdit = requireStaff(db, ["admin", "content"]);
  const current = () => homeForStaff(db, mediaBaseOf(storage));

  return async (app) => {
    app.addContentTypeParser(
      [...ACCEPTED_TYPES],
      { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES },
      (_request, body, done) => done(null, body),
    );

    app.get("/admin-api/home", { preHandler: canEdit, schema: { response: { 200: AdminHome } } }, current);

    app.put(
      "/admin-api/home",
      { preHandler: canEdit, schema: { body: HomeSettingsInput, response: { 200: AdminHome } } },
      async (request) => {
        const staffId = request.staff?.id ?? null;
        await saveHome(db, request.body, staffId);
        await audit(db, staffId, "home.updated", "settings", "home");
        return current();
      },
    );

    app.post(
      "/admin-api/home/referral-photo",
      {
        preHandler: canEdit,
        bodyLimit: MAX_UPLOAD_BYTES,
        schema: { response: { 200: AdminHome, 415: ApiError, 422: ApiError } },
      },
      async (request, reply) => {
        if (!Buffer.isBuffer(request.body))
          return reply
            .code(415)
            .send({ error: "unsupported_media_type", message: "Send a JPEG, PNG, WebP or AVIF file" });
        const staffId = request.staff?.id ?? null;
        try {
          await setReferralPhoto(db, storage, new Uint8Array(request.body), staffId);
        } catch (error) {
          if (error instanceof ImageRejectedError)
            return reply.code(422).send({ error: `image_${error.reason}`, message: error.message });
          throw error;
        }
        await audit(db, staffId, "home.photo_set", "settings", "home");
        return current();
      },
    );

    app.delete(
      "/admin-api/home/referral-photo",
      { preHandler: canEdit, schema: { response: { 200: AdminHome } } },
      async (request) => {
        const staffId = request.staff?.id ?? null;
        await setReferralPhoto(db, storage, null, staffId);
        await audit(db, staffId, "home.photo_removed", "settings", "home");
        return current();
      },
    );
  };
}
