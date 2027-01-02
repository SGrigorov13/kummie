import {
  Cart,
  CartCountryUpdate,
  CartQuery,
  type ShippingCountry,
  CartLineUpdate,
  CheckoutRequest,
  CheckoutResponse,
  IdParams,
  ClubDropView,
  ComplaintRequest,
  InvoiceRequest,
  RatingRequest,
  ReturnRequest,
  MAX_LINE_QTY,
  savedInvoiceKey,
  OrderDetail,
  OrderList,
  PayResponse,
  PromoCodeRequest,
} from "@kummie/contracts";
import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { customerFromRequest, TERMS_VERSION } from "../accounts/context";
import { randomToken, safeEqual } from "../auth/crypto";
import {
  addresses,
  cartLines,
  carts,
  customers,
  orderEvents,
  orderLines,
  orders,
  products,
  variants,
  salesDocuments,
} from "../db/schema";
import {
  customerCanCancel,
  formatDeliveryWindow,
  KUMMIES_REDEEM_CENTS,
  KUMMIES_REDEEM_COST,
  promoApplies,
  splitCents,
  isMarketOpen,
} from "@kummie/core";
import { t } from "@kummie/i18n";
import { cartView, kummiesPlan, priceCart, pricedLines, resolveCart } from "./cart-store";
import { applyPromo, cartPromo, PromoError, removePromo, reservePromo } from "../promo/service";
import { supplierAvailable } from "../catalogue/availability";
import { documentFileName, renderDocumentPdf } from "../documents/pdf";
import { loadSalesReadiness, runtimeOf } from "../admin/golive";
import { loadCompanySettings } from "../admin/settings-routes";
import { changeOrderStatus, StatusChangeError } from "./lifecycle";
import { isShopHidden, needsOpenShop, SHOP_HIDDEN } from "./visibility";
import { ClubDropError, dropView, enterDrop, openDropFor, reserveDropUnits } from "../club-drops/service";
import { ComplaintError, fileCustomerComplaint } from "../complaints/service";
import { rateOrder, RatingError } from "../ratings/service";
import { requestReturn, ReturnError } from "../returns/service";
import { InvoiceNotPossible, NumberRangeExhausted } from "../documents/issue";
import { nextOwnNumber } from "./own-numbers";
import {
  confirmFreeOrder,
  orderDetail,
  orderNumber,
  requestLateInvoice,
  startPayment,
  vatShares,
  type OrderRow,
  type ShopDeps,
} from "./orders";

const ApiError = z.object({ error: z.string(), message: z.string() });
const CartChanged = ApiError.extend({
  problems: z.array(z.object({ variantId: z.string(), reason: z.string() })),
});
const MAX_LINES = 50;
/** Real sales are switched off (go-live gate, Task 13) — nothing can be paid right now. */
const SALES_CLOSED = { error: "sales_closed", message: "The shop is not taking orders yet" } as const;
const MARKET_CLOSED = { error: "market_closed", message: "We do not deliver to this country yet" } as const;
const MAX_ADDRESSES = 10;

export function shopRoutes(deps: ShopDeps): FastifyPluginAsyncZod {
  const { db, cookieSecure } = deps;

  /** The order if this browser may see it: its customer, or a guest holding the key. */
  async function accessibleOrder(request: FastifyRequest, id: string): Promise<OrderRow | null> {
    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (!order) return null;
    if (order.customerId) {
      const customer = await customerFromRequest(db, request);
      return customer?.id === order.customerId ? order : null;
    }
    const key = request.headers["x-order-key"];
    if (typeof key === "string" && order.accessKey && safeEqual(key, order.accessKey)) {
      return order;
    }
    return null;
  }

  const notFound = { error: "not_found", message: "No such order" } as const;

  return async (app) => {
    // While the shop is hidden (D-103) nothing can be put in a cart, ordered or paid.
    app.addHook("preHandler", async (request, reply) => {
      if (needsOpenShop(request.routeOptions.url ?? "") && (await isShopHidden(db)))
        return reply.code(503).send(SHOP_HIDDEN);
    });

    // ---- Cart ----

    app.get(
      "/cart",
      {
        schema: {
          querystring: CartQuery,
          response: { 200: Cart },
        },
      },
      async (request, reply) => {
        const { cart, customerId } = await resolveCart(db, request, reply, { create: false, cookieSecure });
        const home = cart ? undefined : await openHome(request.query.country);
        return cartView(deps, cart, !!customerId, customerId ?? null, request.query.kummies ?? 0, home);
      },
    );

    /** The site's home country for a new cart, when we deliver there already (D-102, D-120). */
    const openHome = async (country: ShippingCountry = "BG") =>
      country === "BG" || isMarketOpen((await loadCompanySettings(db)).markets, country) ? country : "BG";

    app.put(
      "/cart/lines",
      {
        config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
        schema: {
          body: CartLineUpdate,
          querystring: CartQuery,
          response: { 200: Cart, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const { variantId, qty, add } = request.body;
        const [variant] = await db
          .select({
            id: variants.id,
            active: variants.active,
            status: products.status,
            exchangeOnly: products.exchangeOnly,
            available: supplierAvailable(),
          })
          .from(variants)
          .innerJoin(products, eq(products.id, variants.productId))
          .where(eq(variants.id, variantId));
        if (
          !variant ||
          (qty > 0 && (!variant.active || !variant.available || variant.status !== "published"))
        ) {
          return reply.code(404).send({ error: "unavailable", message: "This product cannot be bought now" });
        }
        // Exclusive Exchange items are for members only: they are bought with Kummies (D-080).
        if (variant.exchangeOnly && qty > 0 && !(await customerFromRequest(db, request))) {
          return reply.code(409).send({ error: "members_only", message: "Sign in to use Kummies" });
        }
        const { cart, customerId } = await resolveCart(db, request, reply, {
          create: true,
          cookieSecure,
          country: await openHome(request.query.country),
        });
        if (!cart) throw new Error("cart not created");
        const [existing] = await db
          .select({ qty: cartLines.qty })
          .from(cartLines)
          .where(and(eq(cartLines.cartId, cart.id), eq(cartLines.variantId, variantId)));
        const next = Math.min(add ? (existing?.qty ?? 0) + qty : qty, MAX_LINE_QTY);
        if (next <= 0) {
          await db
            .delete(cartLines)
            .where(and(eq(cartLines.cartId, cart.id), eq(cartLines.variantId, variantId)));
        } else if (existing) {
          await db
            .update(cartLines)
            .set({ qty: next })
            .where(and(eq(cartLines.cartId, cart.id), eq(cartLines.variantId, variantId)));
        } else {
          const [{ count } = { count: 0 }] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(cartLines)
            .where(eq(cartLines.cartId, cart.id));
          if (count >= MAX_LINES) {
            return reply.code(409).send({ error: "cart_full", message: `At most ${MAX_LINES} products` });
          }
          await db.insert(cartLines).values({ cartId: cart.id, variantId, qty: next });
        }
        await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cart.id));
        return cartView(deps, cart, !!customerId, customerId ?? null);
      },
    );

    app.put(
      "/cart/country",
      { schema: { body: CartCountryUpdate, response: { 200: Cart, 400: ApiError } } },
      async (request, reply) => {
        // Only open markets can be chosen (D-102).
        if (!isMarketOpen((await loadCompanySettings(db)).markets, request.body.country)) {
          return reply.code(400).send(MARKET_CLOSED);
        }
        const { cart, customerId } = await resolveCart(db, request, reply, { create: true, cookieSecure });
        if (!cart) throw new Error("cart not created");
        const [updated] = await db
          .update(carts)
          .set({ country: request.body.country, updatedAt: new Date() })
          .where(eq(carts.id, cart.id))
          .returning();
        return cartView(deps, updated ?? cart, !!customerId, customerId ?? null);
      },
    );

    // ---- Promo codes (members only, D-085) ----

    app.put(
      "/cart/promo",
      {
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        schema: {
          body: PromoCodeRequest,
          response: { 200: Cart, 401: ApiError, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const { cart, customerId } = await resolveCart(db, request, reply, { create: true, cookieSecure });
        if (!cart) throw new Error("cart not created");
        if (!customerId)
          return reply.code(401).send({ error: "sign_in", message: "Promo codes are for members" });
        try {
          await applyPromo(db, cart.id, customerId, request.body.code);
        } catch (error) {
          if (!(error instanceof PromoError)) throw error;
          return reply
            .code(error.code === "not_found" ? 404 : 409)
            .send({ error: `promo_${error.code}`, message: error.message });
        }
        const [updated] = await db.select().from(carts).where(eq(carts.id, cart.id));
        return cartView(deps, updated ?? cart, true, customerId);
      },
    );

    app.post(
      "/cart/promo/remove",
      { schema: { body: z.object({}), response: { 200: Cart } } },
      async (request, reply) => {
        const { cart, customerId } = await resolveCart(db, request, reply, { create: false, cookieSecure });
        if (cart) await removePromo(db, cart.id);
        const [updated] = cart ? await db.select().from(carts).where(eq(carts.id, cart.id)) : [];
        return cartView(deps, updated ?? null, !!customerId, customerId ?? null);
      },
    );

    // ---- Checkout ----

    app.post(
      "/checkout",
      {
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        schema: {
          body: CheckoutRequest,
          response: {
            200: CheckoutResponse,
            400: ApiError,
            409: CartChanged.or(ApiError),
            502: ApiError,
            503: ApiError,
          },
        },
      },
      async (request, reply) => {
        const input = request.body;
        if ((await loadSalesReadiness(db, runtimeOf(deps))).mode === "closed") {
          return reply.code(503).send(SALES_CLOSED);
        }
        const customer = await customerFromRequest(db, request);
        const { cart } = await resolveCart(db, request, reply, { create: false, cookieSecure });
        const country = input.address.country;
        if (!isMarketOpen((await loadCompanySettings(db)).markets, country)) {
          return reply.code(400).send(MARKET_CLOSED);
        }
        // An open Club Drop (members only): promo prices, no €30 minimum, free delivery (D-080).
        const drop = customer ? await openDropFor(db, cart?.clubDropId ?? null) : null;
        const lines = cart ? await pricedLines(db, cart.id, country, drop?.items ?? []) : [];
        if (!cart || lines.length === 0) {
          return reply.code(409).send({ error: "empty_cart", message: "The cart is empty" });
        }
        const problems = lines
          .filter((l) => !l.available)
          .map((l) => ({ variantId: l.variantId, reason: "unavailable" }));
        if (problems.length > 0) {
          return reply
            .code(409)
            .send({ error: "cart_changed", message: "Some products cannot be bought now", problems });
        }
        const email = customer?.email ?? input.email;
        if (!email) return reply.code(400).send({ error: "email_required", message: "Enter your e-mail" });

        // Kummies (D-075, D-080): Exclusive Exchange items are covered by their Kummies; whole blocks
        // of 100 then go on the other goods, only for accounts, up to the rest of the balance.
        // A promo code without a problem: €10 per 100 Kummies or twice the Kummies earned (D-085).
        const promo = await cartPromo(db, cart.promoCodeId, customer?.id ?? null);
        const effects = promo?.effects ?? {
          earnMultiplier: 1,
          blockCents: KUMMIES_REDEEM_CENTS,
          maxBlocks: null,
        };
        const plan = await kummiesPlan(
          db,
          lines,
          customer?.id ?? null,
          input.kummiesBlocks,
          !!drop,
          effects.blockCents,
          effects.maxBlocks,
        );
        if (input.kummiesBlocks > plan.maxBlocks) {
          return reply
            .code(409)
            .send({ error: "kummies_not_available", message: "These Kummies cannot be used now" });
        }
        if (plan.problem) {
          return reply
            .code(409)
            .send({ error: "exchange_not_possible", message: `Exclusive Exchange: ${plan.problem}` });
        }
        const blocks = plan.blocks;
        const { quote, vatCountry } = await priceCart(
          db,
          lines,
          country,
          !!customer,
          new Date(),
          blocks * plan.blockCents,
          plan.exchangeCents,
          !!drop,
          effects.earnMultiplier,
        );
        // The code is spent only when it changes this order (no Kummies used / none earned: kept).
        const promoUsed =
          promo && !promo.problem && customer
            ? promoApplies(promo.promo.kind, { earnedKummies: quote.kummies, blocks })
              ? promo.promo
              : null
            : null;
        // Exchange lines are covered in full; the blocks discount is spread over the other lines by
        // value, so VAT, documents and refunds stay exact.
        const other = splitCents(
          quote.kummiesDiscountCents,
          lines.map((l) => (l.exchangeKummies > 0 ? 0 : l.lineTotalCents)),
        );
        const discounts = lines.map((l, i) => (l.exchangeKummies > 0 ? l.lineTotalCents : (other[i] ?? 0)));
        const shares = vatShares(
          lines.map((l, i) => l.lineTotalCents - (discounts[i] ?? 0)),
          quote.shippingCents,
          quote.vatCents,
        );
        const key = customer ? null : randomToken();
        const { name, line1, line2, city, postcode, phone } = input.address;

        const order = await db
          .transaction(async (tx) => {
            if (cart.country !== country)
              await tx.update(carts).set({ country }).where(eq(carts.id, cart.id));
            // Limited items are never sold beyond their units (locked until the order is stored).
            if (promoUsed && customer) await reservePromo(tx, promoUsed.id, customer.id);
            if (drop) {
              await reserveDropUnits(
                tx,
                drop.drop.id,
                lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
              );
            }
            const ownNumber = await nextOwnNumber(tx, "order");
            const [created] = await tx
              .insert(orders)
              .overridingSystemValue()
              .values({
                ...(ownNumber === null ? {} : { seq: ownNumber }),
                customerId: customer?.id ?? null,
                accessKey: key,
                cartId: cart.id,
                email,
                locale: input.locale,
                country,
                address: { name, line1, line2, city, postcode, country, phone },
                invoice: input.invoice,
                goodsCents: quote.goodsCents,
                shippingCents: quote.shippingCents,
                totalCents: quote.totalCents,
                vatCountry,
                vatRateBp: Math.round(quote.vatRate * 10_000),
                vatCents: quote.vatCents,
                shippingVatCents: shares.shipping,
                kummies: quote.kummies,
                kummiesSpent: blocks * KUMMIES_REDEEM_COST + plan.exchangeKummies,
                clubDropId: drop?.drop.id ?? null,
                promoCodeId: promoUsed?.id ?? null,
                earnMultiplier: promoUsed ? effects.earnMultiplier : 1,
                kummiesBlockCents: promoUsed ? effects.blockCents : KUMMIES_REDEEM_CENTS,
                kummiesDiscountCents: quote.kummiesDiscountCents + quote.exchangeCents,
                termsVersion: TERMS_VERSION,
              })
              .returning();
            if (!created) throw new Error("order not created");
            await tx.insert(orderLines).values(
              lines.map((l, position) => ({
                orderId: created.id,
                variantId: l.variantId,
                productId: l.productId,
                title: l.title,
                version: l.version,
                sku: l.sku,
                sourcing: l.sourcing,
                unitPriceCents: l.priceCents,
                qty: l.qty,
                lineTotalCents: l.lineTotalCents,
                vatCents: shares.lines[position] ?? 0,
                discountCents: discounts[position] ?? 0,
                kummiesCost: l.exchangeKummies,
                // The calculated window is frozen with the order (D-071); otherwise the product's text.
                dispatchEstimate: l.deliveryWindow
                  ? {
                      bg: `${t("bg", "delivery.expected")}: ${formatDeliveryWindow(l.deliveryWindow, "bg")}`,
                      en: `${t("en", "delivery.expected")}: ${formatDeliveryWindow(l.deliveryWindow, "en")}`,
                      ro: `${t("ro", "delivery.expected")}: ${formatDeliveryWindow(l.deliveryWindow, "ro")}`,
                    }
                  : l.dispatchEstimate,
                position,
              })),
            );
            await tx.insert(orderEvents).values({
              orderId: created.id,
              type: "created",
              toStatus: "pending_payment",
              actor: "customer",
              data: { termsVersion: TERMS_VERSION },
            });
            if (customer && input.saveAddress) {
              const [{ count } = { count: 0 }] = await tx
                .select({ count: sql<number>`count(*)::int` })
                .from(addresses)
                .where(eq(addresses.customerId, customer.id));
              if (count < MAX_ADDRESSES) {
                await tx
                  .insert(addresses)
                  .values({ ...input.address, customerId: customer.id, isDefault: count === 0 });
              }
            }
            if (customer && input.saveInvoice && input.invoice) {
              const saved = { [savedInvoiceKey(input.invoice)]: input.invoice };
              await tx
                .update(customers)
                .set({ savedInvoices: sql`${customers.savedInvoices} || ${JSON.stringify(saved)}::jsonb` })
                .where(eq(customers.id, customer.id));
            }
            return created;
          })
          .catch((error: unknown) => {
            if (error instanceof ClubDropError && error.code === "sold_out") return null;
            if (error instanceof PromoError) return "promo" as const;
            throw error;
          });
        if (order === "promo") {
          return reply
            .code(409)
            .send({ error: "promo_invalid", message: "The promo code cannot be used any more" });
        }
        if (!order) {
          return reply
            .code(409)
            .send({ error: "drop_sold_out", message: "A limited Club Drop item is sold out" });
        }

        // Nothing to pay in money (only Kummies items, free delivery): confirmed at once (D-080).
        if (order.totalCents === 0) {
          await confirmFreeOrder(deps, order.id);
          const web = deps.webUrl.replace(/\/$/, "");
          return {
            orderId: order.id,
            number: orderNumber(order.seq),
            orderKey: key,
            redirectUrl: `${web}/${order.locale}/orders/${order.id}?paid=1`,
          };
        }
        try {
          const redirectUrl = await startPayment(deps, order, key);
          return { orderId: order.id, number: orderNumber(order.seq), orderKey: key, redirectUrl };
        } catch (error) {
          request.log.error({ err: error, orderId: order.id }, "payment session failed");
          return reply
            .code(502)
            .send({ error: "payment_unavailable", message: "Payment is not available right now" });
        }
      },
    );

    // ---- Orders ----

    app.get(
      "/orders/:id",
      { schema: { params: IdParams, response: { 200: OrderDetail, 404: ApiError } } },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        return orderDetail(db, order);
      },
    );

    app.post(
      "/orders/:id/pay",
      {
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          response: { 200: PayResponse, 404: ApiError, 409: ApiError, 502: ApiError, 503: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        if ((await loadSalesReadiness(db, runtimeOf(deps))).mode === "closed") {
          return reply.code(503).send(SALES_CLOSED);
        }
        if (order.status !== "pending_payment") {
          return reply
            .code(409)
            .send({ error: "not_payable", message: "This order is already paid or closed" });
        }
        const key =
          typeof request.headers["x-order-key"] === "string" ? request.headers["x-order-key"] : null;
        try {
          return { redirectUrl: await startPayment(deps, order, order.customerId ? null : key) };
        } catch (error) {
          request.log.error({ err: error, orderId: order.id }, "payment session failed");
          return reply
            .code(502)
            .send({ error: "payment_unavailable", message: "Payment is not available right now" });
        }
      },
    );

    app.post(
      "/orders/:id/cancel",
      {
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          response: { 200: OrderDetail, 404: ApiError, 409: ApiError, 502: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        if (!customerCanCancel(order.status)) {
          return reply
            .code(409)
            .send({ error: "not_cancellable", message: "The order is already with the supplier" });
        }
        try {
          const updated = await changeOrderStatus(deps, order.id, "cancelled", "customer");
          return orderDetail(db, updated);
        } catch (error) {
          if (error instanceof StatusChangeError && error.code === "refund_failed") {
            request.log.error({ err: error, orderId: order.id }, "refund failed");
            return reply
              .code(502)
              .send({ error: "refund_failed", message: "The refund could not be made now" });
          }
          if (error instanceof StatusChangeError) {
            return reply.code(409).send({ error: "not_cancellable", message: error.message });
          }
          throw error;
        }
      },
    );

    app.post(
      "/orders/:id/invoice",
      {
        config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          body: InvoiceRequest,
          response: { 200: OrderDetail, 404: ApiError, 409: ApiError, 503: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        if (!(await orderDetail(db, order)).invoiceRequestUntil) {
          return reply.code(409).send({
            error: "invoice_not_possible",
            message: "An invoice can no longer be requested for this order",
          });
        }
        try {
          await requestLateInvoice(deps, order, request.body);
        } catch (error) {
          if (error instanceof InvoiceNotPossible) {
            return reply.code(409).send({ error: "invoice_not_possible", message: error.message });
          }
          if (error instanceof NumberRangeExhausted) {
            request.log.error({ series: error.series }, "document number range used up");
            return reply
              .code(503)
              .send({ error: "numbering_exhausted", message: "Invoices cannot be issued right now" });
          }
          throw error;
        }
        deps.kick?.();
        const [fresh] = await db.select().from(orders).where(eq(orders.id, order.id));
        return orderDetail(db, fresh ?? order);
      },
    );

    // ---- KUMMIE Club Drop (D-080, D-081) ----

    app.get(
      "/club-drops/:token",
      {
        schema: {
          params: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/) }),
          response: { 200: ClubDropView, 404: ApiError },
        },
      },
      async (request, reply) => {
        try {
          return await dropView(db, request.params.token);
        } catch (error) {
          if (error instanceof ClubDropError)
            return reply.code(404).send({ error: "not_found", message: error.message });
          throw error;
        }
      },
    );

    app.post(
      "/club-drops/:token/enter",
      {
        config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
        schema: {
          params: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/) }),
          querystring: CartQuery,
          response: { 200: Cart, 401: ApiError, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const customer = await customerFromRequest(db, request);
        if (!customer)
          return reply.code(401).send({ error: "sign_in", message: "Club Drops are for members" });
        const { cart } = await resolveCart(db, request, reply, {
          create: true,
          cookieSecure,
          country: await openHome(request.query.country),
        });
        if (!cart) throw new Error("cart not created");
        try {
          await enterDrop(db, cart.id, request.params.token);
        } catch (error) {
          if (error instanceof ClubDropError)
            return reply
              .code(error.code === "not_found" ? 404 : 409)
              .send({ error: `drop_${error.code}`, message: error.message });
          throw error;
        }
        const [updated] = await db.select().from(carts).where(eq(carts.id, cart.id));
        return cartView(deps, updated ?? cart, true, customer.id);
      },
    );

    app.post(
      "/orders/:id/rating",
      {
        config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          body: RatingRequest,
          response: { 200: OrderDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        try {
          await rateOrder(db, order, request.body, deps.kick);
        } catch (error) {
          if (error instanceof RatingError)
            return reply.code(409).send({ error: "rating_not_possible", message: error.message });
          throw error;
        }
        return orderDetail(db, order);
      },
    );

    app.post(
      "/orders/:id/returns",
      {
        config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          body: ReturnRequest,
          response: { 200: OrderDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        try {
          await requestReturn(deps, order, request.body);
        } catch (error) {
          if (error instanceof ReturnError)
            return reply.code(409).send({ error: "withdrawal_not_possible", message: error.message });
          throw error;
        }
        return orderDetail(db, order);
      },
    );

    app.post(
      "/orders/:id/complaints",
      {
        config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
        schema: {
          params: IdParams,
          body: ComplaintRequest,
          response: { 200: OrderDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        try {
          await fileCustomerComplaint(deps, order, request.body);
        } catch (error) {
          if (error instanceof ComplaintError)
            return reply
              .code(error.code === "not_found" ? 404 : 409)
              .send({ error: `complaint_${error.code}`, message: error.message });
          throw error;
        }
        return orderDetail(db, order);
      },
    );

    app.get<{ Params: { id: string; documentId: string } }>(
      "/orders/:id/documents/:documentId",
      { schema: { params: z.object({ id: z.string().uuid(), documentId: z.string().uuid() }) } },
      async (request, reply) => {
        const order = await accessibleOrder(request, request.params.id);
        if (!order) return reply.code(404).send(notFound);
        const [doc] = await db
          .select()
          .from(salesDocuments)
          .where(and(eq(salesDocuments.id, request.params.documentId), eq(salesDocuments.orderId, order.id)));
        if (!doc) return reply.code(404).send(notFound);
        const pdf = await renderDocumentPdf(doc);
        return reply
          .header("content-type", "application/pdf")
          .header("cache-control", "private, no-store")
          .header("content-disposition", `attachment; filename="${documentFileName(doc)}"`)
          .send(pdf);
      },
    );

    app.get(
      "/account/orders",
      { schema: { response: { 200: OrderList, 401: ApiError } } },
      async (request, reply) => {
        const customer = await customerFromRequest(db, request);
        if (!customer) return reply.code(401).send({ error: "unauthorized", message: "Please sign in" });
        const rows = await db
          .select()
          .from(orders)
          .where(eq(orders.customerId, customer.id))
          .orderBy(desc(orders.createdAt))
          .limit(100);
        return {
          items: rows.map((o) => ({
            id: o.id,
            number: orderNumber(o.seq),
            status: o.status,
            createdAt: o.createdAt.toISOString(),
            totalCents: o.totalCents,
          })),
        };
      },
    );
  };
}
