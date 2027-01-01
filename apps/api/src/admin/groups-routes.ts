import {
  AdminComeback,
  AdminComebackList,
  AdminGroup,
  AdminGroupList,
  ComebackInput,
  GroupInput,
  IdParams,
  ReturnInput,
} from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  comebacksForStaff,
  createComeback,
  GroupError,
  groupFixed,
  groupForStaff,
  groupsForStaff,
  publishComeback,
  returnGroup,
  saveComeback,
  saveGroup,
  unpublishComeback,
} from "../groups/service";
import type { ShopDeps } from "../shop/orders";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({
  error: z.string(),
  message: z.string(),
  problems: z.array(z.object({ code: z.string(), locale: z.string().optional() })).optional(),
});
const errors = { 404: ApiError, 409: ApiError };
const GroupParams = z.object({ id: z.string().regex(/^[a-z0-9-]{1,80}$/) });

/**
 * Admin → Групи and Admin → Календар (M4 part 2): group facts and the editorial check (D-012),
 * comeback entries with sources, and the e-mail to followers on publishing (D-087).
 */
export function groupsAdminRoutes({ db, shop }: AdminDeps & { shop: ShopDeps }): FastifyPluginAsyncZod {
  const canEdit = requireStaff(db, ["admin", "content"]);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof GroupError)
        return reply.code(error.code === "not_found" ? 404 : 409).send({
          error: `group_${error.code}`,
          message: error.message,
          ...(error.problems.length ? { problems: error.problems } : {}),
        });
      throw error;
    });

    app.get("/admin-api/groups", { preHandler: canEdit, schema: { response: { 200: AdminGroupList } } }, () =>
      groupsForStaff(db),
    );
    app.get(
      "/admin-api/groups/:id",
      { preHandler: canEdit, schema: { params: GroupParams, response: { 200: AdminGroup, ...errors } } },
      (request) => groupForStaff(db, request.params.id),
    );
    app.put(
      "/admin-api/groups/:id",
      {
        preHandler: canEdit,
        schema: { params: GroupParams, body: GroupInput, response: { 200: AdminGroup, ...errors } },
      },
      async (request) => {
        await saveGroup(db, request.params.id, request.body);
        await audit(db, staffId(request), "group.saved", "group", request.params.id, {
          checked: request.body.checked,
        });
        return groupForStaff(db, request.params.id);
      },
    );

    app.post(
      "/admin-api/groups/:id/return",
      {
        preHandler: canEdit,
        schema: { params: GroupParams, body: ReturnInput, response: { 200: AdminGroup, ...errors } },
      },
      async (request) => {
        await returnGroup(db, request.params.id, request.body.note);
        await audit(db, staffId(request), "group.returned", "group", request.params.id, {
          note: request.body.note,
        });
        return groupForStaff(db, request.params.id);
      },
    );

    app.post(
      "/admin-api/groups/:id/fixed",
      { preHandler: canEdit, schema: { params: GroupParams, response: { 200: AdminGroup, ...errors } } },
      async (request) => {
        await groupFixed(db, request.params.id);
        await audit(db, staffId(request), "group.fixed", "group", request.params.id);
        return groupForStaff(db, request.params.id);
      },
    );

    app.get(
      "/admin-api/comebacks",
      { preHandler: canEdit, schema: { response: { 200: AdminComebackList } } },
      () => comebacksForStaff(db),
    );
    app.post(
      "/admin-api/comebacks",
      { preHandler: canEdit, schema: { body: ComebackInput, response: { 200: AdminComeback, ...errors } } },
      async (request) => {
        const created = await createComeback(db, request.body, staffId(request));
        await audit(db, staffId(request), "comeback.created", "comeback", created.id);
        return created;
      },
    );
    app.put(
      "/admin-api/comebacks/:id",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: ComebackInput, response: { 200: AdminComeback, ...errors } },
      },
      async (request) => {
        const saved = await saveComeback(db, request.params.id, request.body, staffId(request), shop.webUrl);
        shop.kick?.();
        await audit(db, staffId(request), "comeback.saved", "comeback", request.params.id);
        return saved;
      },
    );
    app.post(
      "/admin-api/comebacks/:id/publish",
      { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminComeback, ...errors } } },
      async (request) => {
        const published = await publishComeback(db, request.params.id, staffId(request), shop.webUrl);
        shop.kick?.();
        await audit(db, staffId(request), "comeback.published", "comeback", request.params.id, {
          followers: published.followers,
        });
        return published;
      },
    );
    app.post(
      "/admin-api/comebacks/:id/unpublish",
      { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminComeback, ...errors } } },
      async (request) => {
        const hidden = await unpublishComeback(db, request.params.id, staffId(request));
        await audit(db, staffId(request), "comeback.unpublished", "comeback", request.params.id);
        return hidden;
      },
    );
  };
}
