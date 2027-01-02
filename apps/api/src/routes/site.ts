import { randomUUID } from "node:crypto";
import { ContactRequest, OkResponse, TraderInfo } from "@kummie/contracts";
import { freeShippingFromCents } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { loadCompanySettings } from "../admin/settings-routes";
import { loadSalesReadiness, runtimeOf } from "../admin/golive";
import type { EmailMessage } from "../adapters/email";
import { browserWriteGuard } from "../http/browser-guard";
import { enqueue } from "../jobs/outbox";
import type { ShopDeps } from "../shop/orders";

/** Public trader data and delivery terms (ЗЗП, A4, A5) — only what must be shown, never the IBAN. */
export function siteRoutes(shop: ShopDeps): FastifyPluginAsyncZod {
  const { db } = shop;
  return async (app) => {
    app.addHook("preValidation", browserWriteGuard(shop.allowedOrigins));

    app.get("/site/trader", { schema: { response: { 200: TraderInfo } } }, async (_request, reply) => {
      const [company, readiness] = await Promise.all([
        loadCompanySettings(db),
        loadSalesReadiness(db, runtimeOf(shop)),
      ]);
      reply.header("cache-control", "public, max-age=60");
      return {
        legalName: company.legalName,
        eik: company.eik,
        vatNumber: company.vatNumber,
        address: company.registeredAddress,
        email: company.contactEmail,
        phone: company.contactPhone,
        eShopNumber: company.napEShopNumber ?? company.napRfNumber,
        salesMode: readiness.mode,
        shopHidden: readiness.shopHidden,
        markets: company.markets,
        delivery: {
          fees: company.markets.map((country) => ({
            country,
            feeCents: company.deliveryFeesCents[country],
            freeFromCents: freeShippingFromCents(country),
          })),
        },
      };
    });

    /**
     * The form on "Контакти" (D-128): one e-mail to the address in Admin → Фирма, with the visitor's
     * address for "Reply". Nobody else gets a message, so the form cannot be used to mail strangers.
     */
    app.post(
      "/contact",
      {
        config: { rateLimit: { max: 5, timeWindow: "10 minutes" } },
        schema: {
          body: ContactRequest,
          response: { 200: OkResponse, 503: z.object({ error: z.string(), message: z.string() }) },
        },
      },
      async (request, reply) => {
        const { name, email, topic, message, locale, website } = request.body;
        if (website) return { ok: true as const };
        const { contactEmail } = await loadCompanySettings(db);
        if (!contactEmail)
          return reply.code(503).send({ error: "contact_unavailable", message: "No contact e-mail yet" });
        const key = `contact:${randomUUID()}`;
        const topicText = t("bg", `contact.topic.${topic}`);
        const mail: EmailMessage = {
          to: contactEmail,
          replyTo: email,
          subject: t("bg", "admin.contactMail.subject", { topic: topicText, name }),
          text: [
            t("bg", "admin.contactMail.body", {
              name,
              email,
              topic: topicText,
              language: locale.toUpperCase(),
            }),
            message,
            ...(topic === "complaint" ? [t("bg", "admin.contactMail.complaint")] : []),
          ].join("\n\n"),
          locale: "bg",
          category: "transactional",
          idempotencyKey: key,
        };
        await enqueue(db, "email", mail as unknown as Record<string, unknown>, key);
        shop.kick?.();
        return { ok: true as const };
      },
    );
  };
}
