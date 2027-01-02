import type { Cart, CartLine, ProductImage, ShippingCountry } from "@kummie/contracts";
import {
  businessDay,
  exchangeKummies,
  exchangeProblem,
  KUMMIES_REDEEM_CENTS,
  KUMMIES_REDEEM_COST,
  kummiesValueCents,
  latestWindow,
  maxKummiesBlocks,
  promoApplies,
  quoteCart,
  vatCountryFor,
  type Country,
} from "@kummie/core";
import { staffText } from "../catalogue/text";
import { and, eq, inArray, sql } from "drizzle-orm";
import { deliveryWindows } from "../catalogue/delivery";
import { openDropFor } from "../club-drops/service";
import { cartPromo } from "../promo/service";
import { kummiesState } from "../kummies/service";
import type { FastifyReply, FastifyRequest } from "fastify";
import { customerFromRequest } from "../accounts/context";
import { randomToken, sha256 } from "../auth/crypto";
import type { Database } from "../db/client";
import {
  cartLines,
  carts,
  groups,
  productCompliance,
  productImages,
  products,
  subcategories,
  variants,
} from "../db/schema";
import { productImageView } from "../media/urls";
import { loadCompanySettings } from "../admin/settings-routes";
import { supplierAvailable } from "../catalogue/availability";

export const CART_COOKIE = "kummie_cart";
const CART_DAYS = 60;

type Writer = Pick<Database, "select" | "insert" | "update" | "delete">;
export type CartRow = typeof carts.$inferSelect;

function setCartCookie(reply: FastifyReply, token: string, secure: boolean) {
  reply.setCookie(CART_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: new Date(Date.now() + CART_DAYS * 86_400_000),
  });
}

/**
 * The open cart of this browser: the customer's cart when signed in, otherwise the guest cart from
 * the cookie. With `create`, a missing cart is made (and a guest cookie set).
 */
export async function resolveCart(
  db: Database,
  request: FastifyRequest,
  reply: FastifyReply,
  {
    create,
    cookieSecure,
    country = "BG",
  }: { create: boolean; cookieSecure: boolean; country?: ShippingCountry },
): Promise<{ cart: CartRow | null; customerId: string | null }> {
  const customer = await customerFromRequest(db, request);
  if (customer) {
    let [cart] = await db.select().from(carts).where(eq(carts.customerId, customer.id));
    if (!cart && create) {
      [cart] = await db
        .insert(carts)
        .values({ customerId: customer.id, country })
        .onConflictDoNothing()
        .returning();
      cart ??= (await db.select().from(carts).where(eq(carts.customerId, customer.id)))[0];
    }
    return { cart: cart ?? null, customerId: customer.id };
  }
  const token = request.cookies[CART_COOKIE];
  if (token) {
    const [cart] = await db
      .select()
      .from(carts)
      .where(eq(carts.guestTokenHash, sha256(token)));
    if (cart) return { cart, customerId: null };
  }
  if (!create) return { cart: null, customerId: null };
  const fresh = randomToken();
  const [cart] = await db
    .insert(carts)
    .values({ guestTokenHash: sha256(fresh), country })
    .returning();
  setCartCookie(reply, fresh, cookieSecure);
  return { cart: cart ?? null, customerId: null };
}

/**
 * After sign-in: moves the guest cart's lines into the customer's cart (quantities add up, capped
 * at 20) and forgets the guest cart.
 */
export async function mergeGuestCart(
  db: Writer,
  request: FastifyRequest,
  reply: FastifyReply,
  customerId: string,
): Promise<void> {
  const token = request.cookies[CART_COOKIE];
  if (!token) return;
  reply.clearCookie(CART_COOKIE, { path: "/" });
  const [guest] = await db
    .select()
    .from(carts)
    .where(eq(carts.guestTokenHash, sha256(token)));
  if (!guest) return;
  const lines = await db.select().from(cartLines).where(eq(cartLines.cartId, guest.id));
  if (lines.length > 0) {
    let [target] = await db.select().from(carts).where(eq(carts.customerId, customerId));
    if (!target) {
      [target] = await db.insert(carts).values({ customerId, country: guest.country }).returning();
    }
    if (target) {
      for (const line of lines) {
        await db
          .insert(cartLines)
          .values({ cartId: target.id, variantId: line.variantId, qty: line.qty })
          .onConflictDoUpdate({
            target: [cartLines.cartId, cartLines.variantId],
            set: { qty: sql`least(${cartLines.qty} + ${line.qty}, 20)` },
          });
      }
    }
  }
  await db.delete(carts).where(eq(carts.id, guest.id));
}

/** The photo is added for the customer's view only (`cartView`). */
export type PricedLine = Omit<CartLine, "image"> & { productId: string };

/** Cart lines with current catalogue data; `available` says whether they can be bought for `country`. */
export async function pricedLines(
  db: Database,
  cartId: string,
  country: Country,
  /** Limited items of an open Club Drop: their fixed promo price in Kummies (D-081). */
  dropItems: readonly { variantId: string; kummiesPrice: number }[] = [],
): Promise<PricedLine[]> {
  const rows = await db
    .select({
      variantId: cartLines.variantId,
      qty: cartLines.qty,
      sku: variants.sku,
      version: variants.version,
      priceCents: variants.priceCents,
      variantActive: variants.active,
      supplierAvailable: supplierAvailable(),
      productId: products.id,
      slug: products.slug,
      title: products.title,
      status: products.status,
      sourcing: products.sourcing,
      state: products.state,
      categoryId: subcategories.categoryId,
      groupName: groups.name,
      exchangeOnly: products.exchangeOnly,
      dispatchBg: productCompliance.dispatchEstimateBg,
      dispatchEn: productCompliance.dispatchEstimateEn,
      dispatchRo: productCompliance.dispatchEstimateRo,
      regions: productCompliance.deliveryRegions,
    })
    .from(cartLines)
    .innerJoin(variants, eq(variants.id, cartLines.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .innerJoin(subcategories, eq(subcategories.id, products.subcategoryId))
    .leftJoin(groups, eq(groups.id, products.groupId))
    .leftJoin(productCompliance, eq(productCompliance.productId, products.id))
    .where(eq(cartLines.cartId, cartId))
    .orderBy(cartLines.addedAt);
  const windows = await deliveryWindows(
    db,
    rows.map((r) => r.variantId),
  );
  return rows.map((r) => {
    const drop = dropItems.find((d) => d.variantId === r.variantId);
    const priceCents = drop ? kummiesValueCents(drop.kummiesPrice) : r.priceCents;
    return {
      variantId: r.variantId,
      productId: r.productId,
      slug: r.slug,
      title: r.title,
      version: r.version,
      sku: r.sku,
      sourcing: r.sourcing,
      categoryId: r.categoryId,
      groupName: r.groupName,
      preOrder: r.state === "PRE_ORDER",
      priceCents,
      qty: r.qty,
      lineTotalCents: priceCents * r.qty,
      dispatchEstimate: staffText(r.dispatchBg, r.dispatchEn, r.dispatchRo),
      // Poland is not delivered to yet (no courier days): no window there.
      deliveryWindow: country === "PL" ? null : (windows.get(r.variantId)?.[country] ?? null),
      exchangeKummies: drop
        ? drop.kummiesPrice * r.qty
        : r.exchangeOnly
          ? exchangeKummies(r.priceCents) * r.qty
          : 0,
      available:
        r.status === "published" &&
        r.variantActive &&
        r.supplierAvailable &&
        ((r.regions ?? []) as string[]).includes(country),
    };
  });
}

/** Prices the available lines with the admin settings (delivery fee per country, OSS date). */
export async function priceCart(
  db: Database,
  lines: readonly { priceCents: number; qty: number; available: boolean }[],
  country: "BG" | "RO" | "GR",
  signedIn: boolean,
  now = new Date(),
  kummiesDiscountCents = 0,
  exchangeCents = 0,
  /** An open Club Drop: free delivery (D-080). */
  freeShipping = false,
  /** ×2 with a "Двойни Kummies" code (D-085). */
  earnMultiplier = 1,
) {
  const company = await loadCompanySettings(db);
  const shippingFeeCents = company.deliveryFeesCents[country];
  const vatCountry = vatCountryFor(country, businessDay(now), company.ossEffectiveFrom);
  const quote = quoteCart(
    lines.filter((l) => l.available).map((l) => ({ priceCents: l.priceCents, qty: l.qty })),
    country,
    kummiesDiscountCents + exchangeCents,
    now,
    { shippingFeeCents, vatCountry, freeShipping },
  );
  return {
    quote: {
      goodsCents: quote.goodsCents,
      shippingCents: quote.shippingCents,
      totalCents: quote.totalCents,
      vatRate: quote.vatRate,
      vatCents: quote.vatCents,
      // Kummies are for accounts only (A1).
      kummies: signedIn ? quote.kummies * earnMultiplier : 0,
      kummiesBaseCents: quote.kummiesBaseCents,
      shippingFeeCents,
      freeShippingFromCents: quote.freeShippingFromCents,
      kummiesDiscountCents: Math.max(0, quote.creditCents - exchangeCents),
      exchangeCents,
    },
    vatCountry,
  };
}

/**
 * Kummies on a cart (D-075, D-080): Exclusive Exchange items are covered by their Kummies first;
 * blocks of 100 can then go on the other goods, up to what is left of the balance.
 */
export async function kummiesPlan(
  db: Database,
  lines: readonly PricedLine[],
  customerId: string | null,
  wantedBlocks: number,
  inClubDrop = false,
  /** Value of 100 Kummies: €5, or €10 with a "Двойна стойност" code (D-085). */
  blockCents = KUMMIES_REDEEM_CENTS,
  /** The code's cap on its discount, as blocks (D-086); null: no cap. */
  capBlocks: number | null = null,
) {
  const available = lines.filter((l) => l.available);
  const exchange = available.filter((l) => l.exchangeKummies > 0);
  const exchangeKummiesTotal = exchange.reduce((s, l) => s + l.exchangeKummies, 0);
  const exchangeCents = exchange.reduce((s, l) => s + l.lineTotalCents, 0);
  const otherGoods = available
    .filter((l) => l.exchangeKummies === 0)
    .reduce((s, l) => s + l.lineTotalCents, 0);
  const balance = customerId ? (await kummiesState(db, customerId)).balance : 0;
  const maxBlocks = Math.min(
    maxKummiesBlocks(Math.max(0, balance - exchangeKummiesTotal), otherGoods, blockCents),
    capBlocks ?? Number.MAX_SAFE_INTEGER,
  );
  const blocks = Math.min(Math.max(0, Math.floor(wantedBlocks)), maxBlocks);
  const problem = exchangeProblem({
    exchangeKummies: exchangeKummiesTotal,
    signedIn: !!customerId,
    balance,
    discountKummies: blocks * KUMMIES_REDEEM_COST,
    otherGoodsAfterDiscountCents: otherGoods - blocks * blockCents,
    inClubDrop,
  });
  return {
    balance,
    maxBlocks,
    blocks,
    blockCents,
    exchangeKummies: exchangeKummiesTotal,
    exchangeCents,
    problem,
  };
}

/** The first photo of each product. */
async function firstPhotos(db: Database, mediaBaseUrl: string, productIds: string[]) {
  const photos = new Map<string, ProductImage>();
  if (productIds.length === 0) return photos;
  const rows = await db
    .select()
    .from(productImages)
    .where(inArray(productImages.productId, productIds))
    .orderBy(productImages.position);
  for (const row of rows)
    if (!photos.has(row.productId)) photos.set(row.productId, productImageView(mediaBaseUrl, row));
  return photos;
}

export async function cartView(
  { db, mediaBaseUrl }: { db: Database; mediaBaseUrl: string },
  cart: CartRow | null,
  signedIn: boolean,
  customerId: string | null = null,
  wantedBlocks = 0,
  homeCountry: ShippingCountry = "BG",
): Promise<Cart> {
  const country = cart?.country ?? homeCountry;
  const { markets } = await loadCompanySettings(db);
  // A Club Drop opened from its link counts only for members and while it is open (D-080).
  const drop = customerId ? await openDropFor(db, cart?.clubDropId ?? null) : null;
  const lines = cart ? await pricedLines(db, cart.id, country, drop?.items ?? []) : [];
  // A promo code changes the value of 100 Kummies or the Kummies earned (members only, D-085).
  const promo = await cartPromo(db, cart?.promoCodeId ?? null, customerId);
  const effects = promo?.effects ?? { earnMultiplier: 1, blockCents: KUMMIES_REDEEM_CENTS, maxBlocks: null };
  const plan = await kummiesPlan(
    db,
    lines,
    customerId,
    wantedBlocks,
    !!drop,
    effects.blockCents,
    effects.maxBlocks,
  );
  const { quote } = await priceCart(
    db,
    lines,
    country,
    signedIn,
    new Date(),
    plan.blocks * plan.blockCents,
    plan.exchangeCents,
    !!drop,
    effects.earnMultiplier,
  );
  const available = lines.filter((l) => l.available);
  const photos = await firstPhotos(db, mediaBaseUrl, [...new Set(lines.map((l) => l.productId))]);
  return {
    lines: lines.map(({ productId, ...line }) => ({ ...line, image: photos.get(productId) ?? null })),
    country,
    markets,
    count: lines.reduce((sum, l) => sum + l.qty, 0),
    quote,
    // With a pre-order whose day is not calculated, no day is promised for the whole parcel.
    deliveryWindow: available.some((l) => l.preOrder && !l.deliveryWindow)
      ? null
      : latestWindow(available.map((l) => l.deliveryWindow)),
    kummies: customerId
      ? { balance: plan.balance, maxBlocks: plan.maxBlocks, blocks: plan.blocks, blockCents: plan.blockCents }
      : null,
    promo: promo
      ? {
          code: promo.promo.code,
          kind: promo.promo.kind,
          problem: promo.problem,
          applies:
            !promo.problem &&
            promoApplies(promo.promo.kind, { earnedKummies: quote.kummies, blocks: plan.blocks }),
          maxDiscountCents: promo.promo.kind === "double_value" ? promo.promo.maxDiscountCents : null,
        }
      : null,
    exchange: { kummies: plan.exchangeKummies, problem: plan.problem },
    clubDrop: drop ? { name: drop.drop.name, endsAt: drop.drop.endsAt.toISOString() } : null,
  };
}

/** Removes bought variants from a cart after payment. */
export async function clearBought(db: Writer, cartId: string, variantIds: string[]): Promise<void> {
  if (variantIds.length === 0) return;
  await db
    .delete(cartLines)
    .where(and(eq(cartLines.cartId, cartId), inArray(cartLines.variantId, variantIds)));
}
