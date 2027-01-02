import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { AdminPromoCodeList, Cart, KummiesAccount, LoginResponse } from "@kummie/contracts";
import { and, eq, gte, sql } from "drizzle-orm";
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
import { customers, kummiesLedger, orders, products, variants } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const HOUR = 3_600_000;
const ADDRESS = {
  name: "Ани",
  line1: "ул. Шипка 1",
  line2: null,
  city: "София",
  postcode: "1000",
  country: "BG",
  phone: "+359 888 123 456",
};

describe.skipIf(!safe)("KUMMIE promo codes (D-080, D-085) on PostgreSQL", () => {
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
  let staffCookie = "";
  let product = { id: "", priceCents: 0 };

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
      remoteAddress: `10.14.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin, ...headers },
    });
  }
  const staff = (method: "GET" | "POST" | "PUT", path: string, payload?: unknown) =>
    call(method, path, payload, { cookie: staffCookie }, ADMIN);
  async function deliver() {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
  }
  /** A verified member with 1000 Kummies. */
  async function member(address: string) {
    await call("POST", "/auth/signup", {
      email: address,
      password: PASSWORD,
      name: address.split("@")[0],
      birthDate: "1999-03-03",
      locale: "bg",
      acceptTerms: true,
    });
    const verify = (await deliver()).find((m) => m.to === address);
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    const [c] = await handle.db.select().from(customers).where(eq(customers.email, address));
    await handle.db.insert(kummiesLedger).values({
      customerId: c?.id ?? "",
      kind: "adjust",
      amount: 1000,
      at: new Date(Date.now() - 86_400_000),
    });
    return `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
  }
  const cart = async (cookie: string, blocks = 0) =>
    (await call("GET", blocks ? `/cart?kummies=${blocks}` : "/cart", undefined, { cookie })).json() as Cart;
  const balance = async (cookie: string) =>
    ((await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount).balance;
  async function pay(redirectUrl: string) {
    const sessionId = decodeURIComponent(redirectUrl.split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
  }
  const body = { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true };

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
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
      .select({ id: variants.id, priceCents: variants.priceCents })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(products.status, "published"), gte(variants.priceCents, 500)))
      .limit(1);
    product = { id: row?.id ?? "", priceCents: row?.priceCents ?? 0 };
    await createStaff(handle.db, {
      email: "boss@kummie.test",
      name: "Boss",
      role: "admin",
      password: PASSWORD,
    });
    const login = (
      await call(
        "POST",
        "/admin-api/auth/login",
        { email: "boss@kummie.test", password: PASSWORD },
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

  it("doubles the value of 100 Kummies or the Kummies earned, within the code's limits", async () => {
    const ani = await member("ani@kummie.test");
    const bobi = await member("bobi@kummie.test");
    const qty = Math.ceil(3000 / product.priceCents);
    const goods = qty * product.priceCents;

    const window = {
      startsAt: new Date(Date.now() - HOUR).toISOString(),
      endsAt: new Date(Date.now() + 24 * HOUR).toISOString(),
    };
    await staff("POST", "/admin-api/promo-codes", {
      code: "spring2x",
      kind: "double_value",
      ...window,
      totalUses: 1,
      onePerCustomer: true,
      audience: null,
    });
    const list = (
      await staff("POST", "/admin-api/promo-codes", {
        code: "ANI-KUMMIES",
        kind: "double_kummies",
        ...window,
        totalUses: null,
        onePerCustomer: true,
        audience: ["Ani@kummie.test"],
      })
    ).json() as AdminPromoCodeList;
    expect(list.items.map((p) => p.code).toSorted()).toEqual(["ANI-KUMMIES", "SPRING2X"]);
    expect(
      (
        await staff("POST", "/admin-api/promo-codes", {
          code: "SPRING2X",
          kind: "double_value",
          ...window,
          totalUses: null,
          onePerCustomer: true,
          audience: null,
        })
      ).statusCode,
    ).toBe(409);

    // Guests cannot use codes; an unknown code is refused.
    await call("PUT", "/cart/lines", { variantId: product.id, qty, add: false });
    expect((await call("PUT", "/cart/promo", { code: "SPRING2X" })).statusCode).toBe(401);
    expect((await call("PUT", "/cart/promo", { code: "NOPE" }, { cookie: ani })).json().error).toBe(
      "promo_not_found",
    );

    // "Двойна стойност": 100 Kummies = €10 on this order; not spent until Kummies are used.
    await call("PUT", "/cart/lines", { variantId: product.id, qty, add: false }, { cookie: ani });
    let c = (await call("PUT", "/cart/promo", { code: " spring2x " }, { cookie: ani })).json() as Cart;
    expect(c.promo).toEqual({
      code: "SPRING2X",
      kind: "double_value",
      problem: null,
      applies: false,
      maxDiscountCents: null,
    });
    c = await cart(ani, 1);
    expect(c.kummies).toMatchObject({ blocks: 1, blockCents: 1000 });
    expect(c.quote.kummiesDiscountCents).toBe(1000);
    expect(c.promo?.applies).toBe(true);
    const first = (await call("POST", "/checkout", { ...body, kummiesBlocks: 1 }, { cookie: ani })).json();
    let [order] = await handle.db.select().from(orders).where(eq(orders.id, first.orderId));
    expect(order).toMatchObject({ kummiesSpent: 100, kummiesDiscountCents: 1000, kummiesBlockCents: 1000 });
    expect(order?.promoCodeId).toBeTruthy();
    await pay(first.redirectUrl);
    [order] = await handle.db.select().from(orders).where(eq(orders.id, first.orderId));
    expect(order?.status).toBe("paid");
    expect(await balance(ani)).toBe(1000 - 100 + (order?.kummies ?? 0));
    expect((await cart(ani)).promo).toBeNull();

    // Its single use is taken; the other code is not for Боби.
    expect((await call("PUT", "/cart/promo", { code: "SPRING2X" }, { cookie: bobi })).json().error).toBe(
      "promo_used_up",
    );
    expect((await call("PUT", "/cart/promo", { code: "ANI-KUMMIES" }, { cookie: bobi })).json().error).toBe(
      "promo_not_for_you",
    );
    expect(
      ((await staff("GET", "/admin-api/promo-codes")).json() as AdminPromoCodeList).items.find(
        (p) => p.code === "SPRING2X",
      )?.used,
    ).toBe(1);

    // Ани cancels: her 100 Kummies come back, and the use is free again for Боби.
    await call("POST", `/orders/${first.orderId}/cancel`, {}, { cookie: ani });
    expect(await balance(ani)).toBe(1000);
    expect((await call("PUT", "/cart/promo", { code: "SPRING2X" }, { cookie: bobi })).statusCode).toBe(200);

    // "Двойни Kummies": the order earns twice; one use per customer.
    await call("PUT", "/cart/lines", { variantId: product.id, qty, add: false }, { cookie: ani });
    c = (await call("PUT", "/cart/promo", { code: "ani-kummies" }, { cookie: ani })).json() as Cart;
    expect(c.promo?.applies).toBe(true);
    expect(c.quote.kummies).toBe(2 * Math.floor(goods / 100));
    const second = (await call("POST", "/checkout", { ...body, kummiesBlocks: 0 }, { cookie: ani })).json();
    await pay(second.redirectUrl);
    [order] = await handle.db.select().from(orders).where(eq(orders.id, second.orderId));
    expect(order).toMatchObject({ status: "paid", earnMultiplier: 2, kummies: 2 * Math.floor(goods / 100) });
    expect(await balance(ani)).toBe(1000 + 2 * Math.floor(goods / 100));
    expect((await call("PUT", "/cart/promo", { code: "ANI-KUMMIES" }, { cookie: ani })).json().error).toBe(
      "promo_already_used",
    );

    // A stopped code no longer works in a cart.
    const spring = ((await staff("GET", "/admin-api/promo-codes")).json() as AdminPromoCodeList).items.find(
      (p) => p.code === "SPRING2X",
    );
    await staff("PUT", `/admin-api/promo-codes/${spring?.id}`, { active: false });
    expect((await cart(bobi)).promo).toMatchObject({ code: "SPRING2X", problem: "stopped", applies: false });

    // A cap decided later (D-086): €25 on a "Двойна стойност" code → at most two €10 blocks.
    const capped = (
      (
        await staff("POST", "/admin-api/promo-codes", {
          code: "CAPPED",
          kind: "double_value",
          ...window,
          totalUses: null,
          onePerCustomer: true,
          audience: null,
        })
      ).json() as AdminPromoCodeList
    ).items.find((p) => p.code === "CAPPED");
    expect(capped?.maxDiscountCents).toBeNull();
    await call("POST", "/cart/promo/remove", {}, { cookie: bobi });
    await call("PUT", "/cart/lines", { variantId: product.id, qty, add: false }, { cookie: bobi });
    await call("PUT", "/cart/promo", { code: "CAPPED" }, { cookie: bobi });
    const uncapped = Math.min(10, Math.floor(goods / 1000));
    expect((await cart(bobi)).kummies?.maxBlocks).toBe(uncapped);
    const updated = (
      await staff("PUT", `/admin-api/promo-codes/${capped?.id}`, { maxDiscountCents: 2500 })
    ).json() as AdminPromoCodeList;
    expect(updated.items.find((p) => p.code === "CAPPED")?.maxDiscountCents).toBe(2500);
    c = await cart(bobi);
    expect(c.kummies?.maxBlocks).toBe(Math.min(2, uncapped));
    expect(c.promo?.maxDiscountCents).toBe(2500);
    expect(
      (await call("POST", "/checkout", { ...body, kummiesBlocks: 3 }, { cookie: bobi })).json().error,
    ).toBe("kummies_not_available");
  });
});
