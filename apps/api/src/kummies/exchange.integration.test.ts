import { resolve } from "node:path";
import { addDays, businessDay, exchangeKummies, kummiesValidUntil } from "@kummie/core";
import type { Cart, KummiesAccount } from "@kummie/contracts";
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { accountJobHandlers } from "../accounts/erasure";
import { buildApp } from "../app";
import { createDatabase, type DatabaseHandle } from "../db/client";
import {
  customers,
  kummiesLedger,
  orderLines,
  orders,
  products,
  salesDocuments,
  variants,
} from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const PASSWORD = "a long test-only password";
const ADDRESS = {
  name: "Вики",
  line1: "ул. Шипка 1",
  line2: null,
  city: "София",
  postcode: "1000",
  country: "BG",
  phone: "+359 888 123 456",
};

describe.skipIf(!safe)("Exclusive Exchange (D-080) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const fake = new FakePaymentProvider("http://localhost:3001/fake-pay", "test-secret");
  const outbox: EmailMessage[] = [];
  const email: EmailAdapter = {
    name: "memory",
    send: async (m) => {
      outbox.push(m);
      return { messageId: String(outbox.length), accepted: true };
    },
  };
  let ip = 0;
  let cookie = "";
  let exchange = { id: "", priceCents: 0 };
  let regular = { id: "", priceCents: 0 };

  function call(
    method: "GET" | "POST" | "PUT",
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method,
      url: path,
      remoteAddress: `10.11.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: WEB, ...headers },
    });
  }
  async function deliver() {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
  }
  const cart = async () => (await call("GET", "/cart", undefined, { cookie })).json() as Cart;
  const balance = async () =>
    ((await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount).balance;

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    const accounts = { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false };
    const shop = { ...accounts, payments: fake, fakePayments: fake, mediaBaseUrl: "http://localhost/media" };
    app = buildApp({ logger: false, checkDb: async () => "ok", accounts, shop });

    // Two published products: one becomes an Exclusive Exchange item.
    const rows = await handle.db
      .select({ id: variants.id, priceCents: variants.priceCents, productId: products.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(products.status, "published"), gte(variants.priceCents, 500)))
      .limit(20);
    const first = rows[0];
    const other = rows.find((r) => r.productId !== first?.productId);
    if (!first || !other) throw new Error("seed needs two products");
    await handle.db.update(products).set({ exchangeOnly: true }).where(eq(products.id, first.productId));
    exchange = { id: first.id, priceCents: first.priceCents };
    regular = { id: other.id, priceCents: other.priceCents };
    expect(await handle.db.select().from(products).where(ne(products.id, first.productId))).not.toHaveLength(
      0,
    );

    await call("POST", "/auth/signup", {
      email: "viki@kummie.test",
      password: PASSWORD,
      name: "Вики",
      birthDate: "2001-02-02",
      locale: "bg",
      acceptTerms: true,
    });
    const verify = (await deliver()).find((m) => m.to === "viki@kummie.test");
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    cookie = `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
    const [c] = await handle.db.select().from(customers).where(eq(customers.email, "viki@kummie.test"));
    const today = businessDay(new Date());
    await handle.db.insert(kummiesLedger).values({
      customerId: c?.id ?? "",
      kind: "adjust",
      amount: exchangeKummies(exchange.priceCents) + 100,
      validUntil: kummiesValidUntil(addDays(today, -1)),
      at: new Date(Date.now() - 86_400_000),
    });
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("sells an exchange item only for Kummies, to members, with €30 of other goods", async () => {
    const cost = exchangeKummies(exchange.priceCents);
    expect(
      (await call("PUT", "/cart/lines", { variantId: exchange.id, qty: 1, add: true })).json().error,
    ).toBe("members_only");

    await call("PUT", "/cart/lines", { variantId: exchange.id, qty: 1 }, { cookie });
    let c = await cart();
    expect(c.lines[0]?.exchangeKummies).toBe(cost);
    expect(c.exchange).toEqual({ kummies: cost, problem: "min_order" });
    expect(c.quote.exchangeCents).toBe(exchange.priceCents);
    const body = { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true };
    expect((await call("POST", "/checkout", body, { cookie })).json().error).toBe("exchange_not_possible");

    // €30+ of other goods: the exchange item is covered by Kummies, the rest is paid in money.
    const qty = Math.ceil(3000 / regular.priceCents);
    await call("PUT", "/cart/lines", { variantId: regular.id, qty }, { cookie });
    c = await cart();
    expect(c.exchange.problem).toBeNull();
    const otherGoods = qty * regular.priceCents;
    expect(c.quote.totalCents).toBe(otherGoods + c.quote.shippingCents);
    // Only 100 Kummies are left beside the item: at most one €5 block on the other goods.
    expect(c.kummies?.maxBlocks).toBe(1);

    const checkout = (await call("POST", "/checkout", body, { cookie })).json();
    const [order] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));
    expect(order).toMatchObject({ kummiesSpent: cost, kummiesDiscountCents: exchange.priceCents });
    const lines = await handle.db.select().from(orderLines).where(eq(orderLines.orderId, checkout.orderId));
    expect(lines.find((l) => l.kummiesCost > 0)).toMatchObject({
      kummiesCost: cost,
      discountCents: exchange.priceCents,
    });

    const before = await balance();
    const sessionId = decodeURIComponent(String(checkout.redirectUrl).split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    const [paid] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));
    // The Kummies spent; points earned only on the goods paid in money.
    expect(paid?.kummies).toBe(Math.floor(otherGoods / 100));
    expect(await balance()).toBe(before - cost + (paid?.kummies ?? 0));
    const [receipt] = await handle.db
      .select()
      .from(salesDocuments)
      .where(eq(salesDocuments.orderId, checkout.orderId));
    expect(receipt?.snapshot.lines.reduce((s, l) => s + l.totalCents, 0)).toBe(receipt?.totalCents);

    // A full refund gives the Kummies back.
    await call("POST", `/orders/${checkout.orderId}/cancel`, {}, { cookie });
    expect(await balance()).toBe(before);
  });
});
