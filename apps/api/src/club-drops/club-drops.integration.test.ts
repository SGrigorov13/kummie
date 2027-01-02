import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { AdminClubDropList, Cart, ClubDropView, KummiesAccount, LoginResponse } from "@kummie/contracts";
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
import { consents, customers, kummiesLedger, orders, payments, products, variants } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const ADDRESS = {
  name: "Дари",
  line1: "ул. Шипка 1",
  line2: null,
  city: "София",
  postcode: "1000",
  country: "BG",
  phone: "+359 888 123 456",
};

describe.skipIf(!safe)("KUMMIE Club Drop (D-080, D-081) on PostgreSQL", () => {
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
  let limited = { id: "", sku: "" };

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
      remoteAddress: `10.12.${Math.floor(++ip / 250)}.${ip % 250}`,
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
  /** A verified member with Kummies and the "Club drops" opt-in. */
  async function member(address: string) {
    await call("POST", "/auth/signup", {
      email: address,
      password: PASSWORD,
      name: address.split("@")[0],
      birthDate: "2000-03-03",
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
    await handle.db
      .insert(consents)
      .values({ customerId: c?.id ?? "", kind: "notify_club_drops", granted: true, source: "account" });
    return `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
  }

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
      .select({ id: variants.id, sku: variants.sku })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(products.status, "published"), gte(variants.priceCents, 500)))
      .limit(1);
    limited = { id: row?.id ?? "", sku: row?.sku ?? "" };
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

  it("opens a drop by link: a limited item for Kummies, no minimum, free delivery, first come first served", async () => {
    const dari = await member("dari@kummie.test");
    const bobi = await member("bobi@kummie.test");

    // Staff create the drop (open now for 72 h), add one limited item (300 Kummies, 1 unit) and send the link.
    let list = (
      await staff("POST", "/admin-api/club-drops", {
        name: "Пролетен Club Drop",
        startsAt: new Date(Date.now() - 3_600_000).toISOString(),
        endsAt: new Date(Date.now() + 71 * 3_600_000).toISOString(),
      })
    ).json() as AdminClubDropList;
    const id = list.items[0]?.id ?? "";
    list = (
      await staff("PUT", `/admin-api/club-drops/${id}/items`, {
        sku: limited.sku,
        kummiesPrice: 300,
        unitLimit: 1,
      })
    ).json() as AdminClubDropList;
    expect(list.items[0]?.items).toEqual([
      expect.objectContaining({ kummiesPrice: 300, unitLimit: 1, remaining: 1 }),
    ]);
    await deliver();
    await staff("POST", `/admin-api/club-drops/${id}/send`, {});
    const mails = await deliver();
    expect(mails.map((m) => m.to).toSorted()).toEqual(["bobi@kummie.test", "dari@kummie.test"]);
    const token = /club\/drop\/([A-Za-z0-9_-]+)/.exec(mails[0]?.text ?? "")?.[1] ?? "";

    const view = (await call("GET", `/club-drops/${token}`)).json() as ClubDropView;
    expect(view).toMatchObject({ open: true, items: [{ kummiesPrice: 300, remaining: 1 }] });
    expect((await call("POST", `/club-drops/${token}/enter`, {})).statusCode).toBe(401);

    // Dari opens the link, puts the item in the cart: 300 Kummies, nothing to pay, free delivery.
    await call("POST", `/club-drops/${token}/enter`, {}, { cookie: dari });
    await call("PUT", "/cart/lines", { variantId: limited.id, qty: 1, add: true }, { cookie: dari });
    const cart = (await call("GET", "/cart", undefined, { cookie: dari })).json() as Cart;
    expect(cart.clubDrop?.name).toBe("Пролетен Club Drop");
    expect(cart.lines[0]).toMatchObject({ exchangeKummies: 300, priceCents: 1500 });
    expect(cart.exchange.problem).toBeNull(); // no €30 minimum during the drop
    expect(cart.quote).toMatchObject({ shippingCents: 0, totalCents: 0 });

    // Bobi has it in the cart too; Dari checks out first.
    await call("POST", `/club-drops/${token}/enter`, {}, { cookie: bobi });
    await call("PUT", "/cart/lines", { variantId: limited.id, qty: 1, add: true }, { cookie: bobi });
    const body = { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true };
    const done = (await call("POST", "/checkout", body, { cookie: dari })).json();
    expect(done.redirectUrl).toContain(`/bg/orders/${done.orderId}?paid=1`);
    const [order] = await handle.db.select().from(orders).where(eq(orders.id, done.orderId));
    expect(order).toMatchObject({ status: "paid", totalCents: 0, kummiesSpent: 300, clubDropId: id });
    expect(await handle.db.select().from(payments).where(eq(payments.orderId, done.orderId))).toEqual([]);
    const balance = async (cookie: string) =>
      ((await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount).balance;
    expect(await balance(dari)).toBe(700);

    // The single unit is gone: Bobi cannot buy it.
    expect((await call("POST", "/checkout", body, { cookie: bobi })).json().error).toBe("drop_sold_out");
    expect(((await call("GET", `/club-drops/${token}`)).json() as ClubDropView).items[0]?.remaining).toBe(0);

    // Dari cancels: the Kummies come back and the unit is free again.
    await call("POST", `/orders/${done.orderId}/cancel`, {}, { cookie: dari });
    expect(await balance(dari)).toBe(1000);
    expect(((await call("GET", `/club-drops/${token}`)).json() as ClubDropView).items[0]?.remaining).toBe(1);
  });
});
