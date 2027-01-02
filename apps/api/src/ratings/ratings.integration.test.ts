import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { LoginResponse, OrderDetail, RatingList } from "@kummie/contracts";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { accountJobHandlers } from "../accounts/erasure";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { orderEvents, orders, products, settings, variants } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";
import { queueStatusEmail } from "../shop/lifecycle";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const STAFF_PASSWORD = "staff-test-Passw0rd!";
const ADDRESS = {
  name: "Петя Колева",
  line1: "ул. Морска 3",
  line2: null,
  city: "Варна",
  postcode: "9000",
  country: "BG",
  phone: "+359 888 111 222",
};

describe.skipIf(!safe)("Order ratings (D-072) on PostgreSQL", () => {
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
  let variantId = "";
  let staffCookie = "";

  function call(
    method: "GET" | "POST" | "PUT",
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
    origin = WEB,
  ) {
    return app.inject({
      method,
      url: path,
      remoteAddress: `10.6.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin, ...headers },
    });
  }
  const staff = (method: "GET" | "POST", path: string, payload?: unknown) =>
    call(method, path, payload, { cookie: staffCookie }, ADMIN);
  async function deliver() {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
  }

  async function paidOrder() {
    const add = await call("PUT", "/cart/lines", { variantId, qty: 1, add: true });
    const cookie = add.cookies.find((c) => c.name === "kummie_cart");
    const order = (
      await call(
        "POST",
        "/checkout",
        { email: "petya@kummie.test", locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true },
        { cookie: `kummie_cart=${cookie?.value}` },
      )
    ).json() as { orderId: string; orderKey: string; redirectUrl: string; number: string };
    const sessionId = decodeURIComponent(order.redirectUrl.split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    return { ...order, key: { "x-order-key": order.orderKey } };
  }
  async function markDelivered(orderId: string, daysAgo: number) {
    await handle.db.update(orders).set({ status: "delivered" }).where(eq(orders.id, orderId));
    await handle.db.insert(orderEvents).values({
      orderId,
      type: "operations",
      fromStatus: "out_for_delivery",
      toStatus: "delivered",
      actor: "system",
      at: new Date(Date.now() - daysAgo * 86_400_000),
    });
  }

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    await handle.db.insert(settings).values({ key: "company", value: { contactEmail: "hello@kummie.eu" } });
    const accounts = { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false };
    const shop = { ...accounts, payments: fake, fakePayments: fake, mediaBaseUrl: "http://localhost/media" };
    app = buildApp({
      logger: false,
      checkDb: async () => "ok",
      accounts,
      shop,
      admin: {
        db: handle.db,
        secretBox: createSecretBox(randomBytes(32).toString("base64")),
        allowedOrigins: [ADMIN],
        cookieSecure: false,
        shop,
      },
    });
    const [row] = await handle.db
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(products.status, "published"))
      .limit(1);
    variantId = row?.id ?? "";
    await createStaff(handle.db, {
      email: "boss@kummie.test",
      name: "Boss",
      role: "admin",
      password: STAFF_PASSWORD,
    });
    const login = (
      await call(
        "POST",
        "/admin-api/auth/login",
        { email: "boss@kummie.test", password: STAFF_PASSWORD },
        {},
        ADMIN,
      )
    ).json() as LoginResponse;
    if (login.step !== "enroll") throw new Error("expected enrolment");
    const enrolled = await call(
      "POST",
      "/admin-api/auth/enroll",
      { challenge: login.challenge, code: totpCode(login.secret, timeStep()) },
      {},
      ADMIN,
    );
    staffCookie = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("lets the customer rate a delivered order; low ratings reach the shop at once", async () => {
    const order = await paidOrder();
    const low = { stars: 2, comment: "Кутията беше смачкана." };
    expect((await call("POST", `/orders/${order.orderId}/rating`, low, order.key)).statusCode).toBe(409);
    await markDelivered(order.orderId, 2);
    expect((await call("POST", `/orders/${order.orderId}/rating`, low)).statusCode).toBe(404);
    const before = (
      await call("GET", `/orders/${order.orderId}`, undefined, order.key)
    ).json() as OrderDetail;
    expect(before).toMatchObject({ canRate: true, rating: null });

    await deliver();
    const rated = await call("POST", `/orders/${order.orderId}/rating`, low, order.key);
    expect(rated.statusCode).toBe(200);
    expect((rated.json() as OrderDetail).rating).toEqual({ stars: 2, comment: "Кутията беше смачкана." });
    const [note] = await deliver();
    expect(note?.to).toBe("hello@kummie.eu");
    expect(note?.subject).toBe(`Ниска оценка 2★ за поръчка ${order.number}`);
    expect(note?.text).toContain("Кутията беше смачкана.");

    // Staff put it right and write down what they did.
    let list = (await staff("GET", "/admin-api/ratings?low=1")).json() as RatingList;
    expect(list).toMatchObject({ count: 1, average: 2, distribution: [0, 1, 0, 0, 0] });
    const id = list.items[0]?.id;
    expect((await staff("POST", `/admin-api/ratings/${id}/handled`, { note: "Ок" })).statusCode).toBe(400);
    list = (
      await staff("POST", `/admin-api/ratings/${id}/handled`, { note: "Изпратихме нова кутия." })
    ).json() as RatingList;
    expect(list.items[0]).toMatchObject({ handledNote: "Изпратихме нова кутия." });
    expect((await staff("POST", `/admin-api/ratings/${id}/handled`, { note: "Отново" })).statusCode).toBe(
      409,
    );
    expect((await call("GET", "/admin-api/ratings", undefined, {}, ADMIN)).statusCode).toBe(401);

    // The customer may change it; a high rating sends no note, and every rating counts.
    await call("POST", `/orders/${order.orderId}/rating`, { stars: 5, comment: null }, order.key);
    expect(await deliver()).toEqual([]);
    list = (await staff("GET", "/admin-api/ratings")).json() as RatingList;
    expect(list).toMatchObject({ count: 1, average: 5, distribution: [0, 0, 0, 0, 1] });
    expect(list.items[0]).toMatchObject({ stars: 5, handledAt: null });
  });

  it("closes 30 days after delivery and invites in the delivered e-mail", async () => {
    const order = await paidOrder();
    await markDelivered(order.orderId, 31);
    const detail = (
      await call("GET", `/orders/${order.orderId}`, undefined, order.key)
    ).json() as OrderDetail;
    expect(detail.canRate).toBe(false);
    expect(
      (await call("POST", `/orders/${order.orderId}/rating`, { stars: 4, comment: null }, order.key)).json()
        .error,
    ).toBe("rating_not_possible");

    // The "delivered" e-mail invites to rate — the same for everyone, no reward.
    const [row] = await handle.db.select().from(orders).where(eq(orders.id, order.orderId));
    await deliver();
    if (row) await handle.db.transaction((tx) => queueStatusEmail({ webUrl: WEB }, tx, row, "delivered"));
    const [mail] = await deliver();
    expect(mail?.text).toContain("Можеш да оцениш поръчката от 1 до 5 звезди");
    expect(mail?.text).not.toMatch(/Kummies|отстъпка/);
  });
});
