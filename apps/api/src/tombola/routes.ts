import {
  ParentConfirmInput,
  ParentTokenInput,
  ParentView,
  TombolaEnterInput,
  TombolaPage,
  TombolaParentRequest,
  SiteLocale,
} from "@kummie/contracts";
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { customerFromRequest, type AccountDeps } from "../accounts/context";
import { browserWriteGuard } from "../http/browser-guard";
import {
  askParent,
  enterTombola,
  parentConfirm,
  parentPrize,
  parentView,
  parentWithdraw,
  TombolaError,
  tombolaPage,
  withdrawEntry,
} from "./service";

const ApiError = z.object({ error: z.string(), message: z.string() });
const LocaleQuery = z.object({ locale: SiteLocale.default("bg") });
const IdParams = z.object({ id: z.uuid() });
const errors = { 401: ApiError, 404: ApiError, 409: ApiError, 429: ApiError };
const limit = (max: number) => ({ rateLimit: { max, timeWindow: "1 minute" } });

function sendError(reply: FastifyReply, error: unknown) {
  if (!(error instanceof TombolaError)) throw error;
  const code = error.code === "not_found" ? 404 : error.code === "too_many" ? 429 : 409;
  return reply.code(code).send({ error: `tombola_${error.code}`, message: error.message });
}

/**
 * The quarterly tombola for members (D-080, D-084): the public page, entering and withdrawing,
 * the parent's e-mail for under-18s, and the parent's link (token in the body, never the URL).
 */
export function tombolaRoutes(deps: AccountDeps): FastifyPluginAsyncZod {
  const { db } = deps;
  return async (app) => {
    app.addHook("preValidation", browserWriteGuard(deps.allowedOrigins));

    app.get(
      "/tombola",
      { schema: { querystring: LocaleQuery, response: { 200: TombolaPage } } },
      async (request) => tombolaPage(db, request.query.locale, await customerFromRequest(db, request)),
    );

    const memberAction = (
      path: string,
      body: z.ZodType,
      action: (
        id: string,
        customer: NonNullable<Awaited<ReturnType<typeof customerFromRequest>>>,
        body: never,
        ip: string,
      ) => Promise<void>,
    ) =>
      app.post(
        path,
        {
          config: limit(10),
          schema: {
            params: IdParams,
            querystring: LocaleQuery,
            body,
            response: { 200: TombolaPage, ...errors },
          },
        },
        async (request, reply) => {
          const customer = await customerFromRequest(db, request);
          if (!customer)
            return reply.code(401).send({ error: "sign_in", message: "The tombola is for members" });
          try {
            await action(request.params.id, customer, request.body as never, request.ip);
          } catch (error) {
            return sendError(reply, error);
          }
          deps.kick?.();
          return tombolaPage(db, request.query.locale, customer);
        },
      );

    memberAction(
      "/tombola/:id/enter",
      TombolaEnterInput,
      (id, customer, body: z.infer<typeof TombolaEnterInput>, ip) =>
        enterTombola(db, id, customer, body.rulesVersion, ip),
    );
    memberAction("/tombola/:id/withdraw", z.object({}), (id, customer) => withdrawEntry(db, id, customer));
    memberAction(
      "/tombola/:id/parent",
      TombolaParentRequest,
      (id, customer, body: z.infer<typeof TombolaParentRequest>) =>
        askParent(db, id, customer, body.email, deps.webUrl),
    );

    const parentAction = (
      path: string,
      body: z.ZodType,
      action: (body: never, ip: string) => Promise<void>,
    ) =>
      app.post(
        path,
        { config: limit(20), schema: { body, response: { 200: ParentView, ...errors } } },
        async (request, reply) => {
          const input = request.body as { token: string };
          try {
            await action(request.body as never, request.ip);
            return await parentView(db, input.token);
          } catch (error) {
            return sendError(reply, error);
          }
        },
      );

    parentAction("/tombola/parent/view", ParentTokenInput, async () => {});
    parentAction(
      "/tombola/parent/confirm",
      ParentConfirmInput,
      (body: z.infer<typeof ParentConfirmInput>, ip) => parentConfirm(db, body.token, body.name, ip),
    );
    parentAction("/tombola/parent/withdraw", ParentTokenInput, (body: z.infer<typeof ParentTokenInput>) =>
      parentWithdraw(db, body.token),
    );
    parentAction("/tombola/parent/prize", ParentTokenInput, (body: z.infer<typeof ParentTokenInput>, ip) =>
      parentPrize(db, body.token, ip),
    );
  };
}
