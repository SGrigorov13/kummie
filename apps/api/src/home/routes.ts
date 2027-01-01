import { HomePage, SiteLocale } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { homePage, type HomeDeps } from "./service";

/** GET /home — every block of the home page in one answer (D17). */
export function homeRoutes(deps: HomeDeps): FastifyPluginAsyncZod {
  return async (app) => {
    app.get(
      "/home",
      {
        schema: {
          querystring: z.object({ locale: SiteLocale.default("bg") }),
          response: { 200: HomePage },
        },
      },
      async (request, reply) => {
        reply.header("cache-control", "public, max-age=60");
        return homePage(deps, request.query.locale);
      },
    );
  };
}
