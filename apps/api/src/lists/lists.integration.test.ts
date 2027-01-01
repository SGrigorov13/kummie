import { resolve } from "node:path";
import type { CustomerLists } from "@kummie/contracts";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { accountJobHandlers } from "../accounts/erasure";
import { buildApp } from "../app";
import { createDatabase, type DatabaseHandle } from "../db/client";
import {
  consents,
  customerLists,
  customers,
  products,
  supplierOffers,
  suppliers,
  variants,
} from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";
import { sendRestockAlerts } from "./service";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const PASSWORD = "a long test-only password";
/** 12:00 and 23:00 in Sofia (UTC+2 in winter). */
const NOON = new Date("2026-12-01T10:00:00Z");
const NIGHT = new Date("2026-12-01T21:00:00Z");

describe.skipIf(!safe)("Wishlist, collection and back-in-stock (D-077) on PostgreSQL", () => {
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
  let customerId = "";
  let slug = "";
  let variantIds: string[] = [];

  function call(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method,
      url: path,
      remoteAddress: `10.9.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: WEB, ...headers },
    });
  }
  async function deliver() {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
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
    app = buildApp({ logger: false, checkDb: async () => "ok", accounts, shop });
    const [product] = await handle.db
      .select({ id: products.id, slug: products.slug })
      .from(products)
      .where(eq(products.status, "published"))
      .limit(1);
    slug = product?.slug ?? "";
    variantIds = (
      await handle.db
        .select({ id: variants.id })
        .from(variants)
        .where(eq(variants.productId, product?.id ?? ""))
    ).map((v) => v.id);

    await call("POST", "/auth/signup", {
      email: "fan@kummie.test",
      password: PASSWORD,
      name: "Фен",
      birthDate: "2000-01-01",
      locale: "bg",
      acceptTerms: true,
    });
    const verify = (await deliver()).find((m) => m.to === "fan@kummie.test");
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    cookie = `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
    const [c] = await handle.db.select().from(customers).where(eq(customers.email, "fan@kummie.test"));
    customerId = c?.id ?? "";
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("keeps the lists in the account and merges the browser's lists on sign-in", async () => {
    expect((await call("GET", "/account/lists")).statusCode).toBe(401);
    const merged = await call(
      "POST",
      "/account/lists/merge",
      { wishlist: ["a-one", "a-two"], owned: ["a-three"], follows: ["bts"] },
      { cookie },
    );
    expect(merged.json()).toEqual({ wishlist: ["a-one", "a-two"], owned: ["a-three"], follows: ["bts"] });
    // Merging again adds nothing twice.
    const again = (
      await call(
        "POST",
        "/account/lists/merge",
        { wishlist: ["a-two", "a-four"], owned: [], follows: ["bts"] },
        { cookie },
      )
    ).json() as CustomerLists;
    expect(again.wishlist).toEqual(["a-one", "a-two", "a-four"]);
    expect(again.follows).toEqual(["bts"]);
    const removed = (
      await call("DELETE", "/account/lists/wishlist/a-one", undefined, { cookie })
    ).json() as CustomerLists;
    expect(removed.wishlist).toEqual(["a-two", "a-four"]);
    expect((await call("PUT", "/account/lists/follow/Bad Id", {}, { cookie })).statusCode).toBe(400);
  });

  it("e-mails 'back in stock' once, only with the opt-in and never at night", async () => {
    // Nobody has the product right now: one supplier, offers switched off.
    await handle.db.insert(suppliers).values({ id: "sp", name: "Supplier" });
    await handle.db.insert(supplierOffers).values(
      variantIds.map((variantId, i) => ({
        variantId,
        supplierId: "sp",
        supplierSku: `SP-${i}`,
        unitCostCents: 500,
        active: false,
      })),
    );
    await call("PUT", `/account/lists/wishlist/${slug}`, {}, { cookie });
    const [row] = await handle.db
      .select()
      .from(customerLists)
      .where(and(eq(customerLists.customerId, customerId), eq(customerLists.itemId, slug)));
    expect(row?.lastAvailable).toBe(false);

    // Back with the supplier: without the opt-in no e-mail, but the change is remembered.
    await handle.db.update(supplierOffers).set({ active: true }).where(eq(supplierOffers.supplierId, "sp"));
    expect(await sendRestockAlerts(handle.db, WEB, NOON)).toBe(0);

    // Out again, then the customer switches the notification on; back again.
    await handle.db.update(supplierOffers).set({ active: false }).where(eq(supplierOffers.supplierId, "sp"));
    await sendRestockAlerts(handle.db, WEB, NOON);
    await handle.db
      .insert(consents)
      .values({ customerId, kind: "notify_restocks", granted: true, source: "account" });
    await handle.db.update(supplierOffers).set({ active: true }).where(eq(supplierOffers.supplierId, "sp"));
    expect(await sendRestockAlerts(handle.db, WEB, NIGHT)).toBe(0); // quiet hours: waits
    await deliver();
    expect(await sendRestockAlerts(handle.db, WEB, NOON)).toBe(1);
    const [mail] = await deliver();
    expect(mail?.to).toBe("fan@kummie.test");
    expect(mail?.subject).toMatch(/отново е в наличност$/);
    expect(mail?.text).toContain(`/bg/shop/${slug}`);
    expect(await sendRestockAlerts(handle.db, WEB, NOON)).toBe(0);
  });
});
