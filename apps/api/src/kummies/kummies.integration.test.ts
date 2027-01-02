import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { addDays, businessDay, kummiesValidUntil } from "@kummie/core";
import type { Cart, KummiesAccount, LoginResponse } from "@kummie/contracts";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { accountJobHandlers } from "../accounts/erasure";
import { FakeCarrier } from "../adapters/fake-carrier";
import { FileSupplierAdapter } from "../adapters/fake-supplier";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import {
  batches,
  batchLines,
  customers,
  kummiesLedger,
  orderLines,
  orders,
  products,
  refunds,
  salesDocuments,
  shortages,
  suppliers,
  variants,
} from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";
import { sendKummiesReminders } from "./service";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const ADDRESS = {
  name: "Ани Петрова",
  line1: "ул. Шипка 1",
  line2: null,
  city: "София",
  postcode: "1000",
  country: "BG",
  phone: "+359 888 123 456",
};

describe.skipIf(!safe)("Kummies in the account and at checkout (D-075) on PostgreSQL", () => {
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
  let qty = 1;
  let cookie = "";
  let customerId = "";
  let staffCookie = "";
  const today = businessDay(new Date());
  const earnedOn = addDays(today, -10);

  function call(
    method: "GET" | "POST" | "PUT",
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method,
      url: path,
      remoteAddress: `10.8.${Math.floor(++ip / 250)}.${ip % 250}`,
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
        operations: {
          db: handle.db,
          webUrl: WEB,
          supplier: new FileSupplierAdapter("."),
          carriers: [new FakeCarrier()],
        },
      },
    });
    await createStaff(handle.db, {
      email: "boss@kummie.test",
      name: "Boss",
      role: "admin",
      password: PASSWORD,
    });
    const login = (
      await app.inject({
        method: "POST",
        url: "/admin-api/auth/login",
        payload: { email: "boss@kummie.test", password: PASSWORD },
        headers: { origin: ADMIN },
      })
    ).json() as LoginResponse;
    if (login.step !== "enroll") throw new Error("expected enrolment");
    const enrolled = await app.inject({
      method: "POST",
      url: "/admin-api/auth/enroll",
      payload: { challenge: login.challenge, code: totpCode(login.secret, timeStep()) },
      headers: { origin: ADMIN },
    });
    staffCookie = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
    const [row] = await handle.db
      .select({ id: variants.id, priceCents: variants.priceCents })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(products.status, "published"))
      .limit(1);
    if (!row) throw new Error("seed has no published product");
    variantId = row.id;
    qty = Math.min(20, Math.ceil(4500 / row.priceCents)); // €45+ of goods

    await call("POST", "/auth/signup", {
      email: "ani@kummie.test",
      password: PASSWORD,
      name: "Ани",
      birthDate: "1998-01-01",
      locale: "bg",
      acceptTerms: true,
    });
    const verify = (await deliver()).find((m) => m.to === "ani@kummie.test");
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    const c = verified.cookies.find((x) => x.name === "kummie_session");
    cookie = `kummie_session=${c?.value}`;
    const [customer] = await handle.db.select().from(customers).where(eq(customers.email, "ani@kummie.test"));
    customerId = customer?.id ?? "";
    // 250 Kummies earned earlier (an adjustment from before, valid 6 months).
    await handle.db.insert(kummiesLedger).values({
      customerId,
      kind: "earn",
      amount: 250,
      earnedOn,
      validUntil: kummiesValidUntil(earnedOn),
      at: new Date(`${earnedOn}T10:00:00Z`),
    });
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("shows the balance, spends 2 blocks at checkout on payment and gives them back on a full refund", async () => {
    let account = (await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount;
    expect(account).toMatchObject({ balance: 250, usableCents: 1000 });
    expect(account.nextExpiry?.validUntil).toBe(kummiesValidUntil(earnedOn));

    await call("PUT", "/cart/lines", { variantId, qty, add: true }, { cookie });
    const plain = (await call("GET", "/cart", undefined, { cookie })).json() as Cart;
    const preview = (await call("GET", "/cart?kummies=2", undefined, { cookie })).json() as Cart;
    expect(plain.kummies).toMatchObject({ balance: 250, maxBlocks: 2, blocks: 0 });
    expect(preview.quote.kummiesDiscountCents).toBe(1000);
    expect(preview.quote.totalCents).toBe(plain.quote.goodsCents + preview.quote.shippingCents - 1000);
    expect(
      ((await call("GET", "/cart?kummies=9", undefined, { cookie })).json() as Cart).kummies?.blocks,
    ).toBe(2);

    const body = { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true };
    expect((await call("POST", "/checkout", { ...body, kummiesBlocks: 3 }, { cookie })).json().error).toBe(
      "kummies_not_available",
    );
    const checkout = (await call("POST", "/checkout", { ...body, kummiesBlocks: 2 }, { cookie })).json();
    const [order] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));
    expect(order).toMatchObject({
      kummiesSpent: 200,
      kummiesDiscountCents: 1000,
      totalCents: preview.quote.totalCents,
    });
    const lines = await handle.db.select().from(orderLines).where(eq(orderLines.orderId, checkout.orderId));
    expect(lines.reduce((s, l) => s + l.discountCents, 0)).toBe(1000);
    // Nothing is spent before the payment.
    expect(
      (await handle.db.select().from(kummiesLedger).where(eq(kummiesLedger.orderId, checkout.orderId)))
        .length,
    ).toBe(0);

    const sessionId = decodeURIComponent(String(checkout.redirectUrl).split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    account = (await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount;
    // 250 − 200 spent + what this order earned (on goods after the discount).
    const [paid] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));
    expect(paid?.kummies).toBe(Math.floor(((paid?.goodsCents ?? 0) - 1000) / 100));
    expect(account.balance).toBe(50 + (paid?.kummies ?? 0));
    expect(account.history.map((h) => h.kind)).toEqual(expect.arrayContaining(["earn", "spend"]));

    // The receipt shows the goods at their price and the discount as its own line; it adds up.
    const [receipt] = await handle.db
      .select()
      .from(salesDocuments)
      .where(eq(salesDocuments.orderId, checkout.orderId));
    expect(receipt?.totalCents).toBe(paid?.totalCents);
    expect(receipt?.snapshot.lines.at(-2)).toMatchObject({
      name: "Отстъпка с Kummies (200)",
      totalCents: -1000,
    });
    expect(receipt?.snapshot.lines.reduce((s, l) => s + l.totalCents, 0)).toBe(receipt?.totalCents);
    expect(receipt?.snapshot.lines.reduce((s, l) => s + l.vatCents, 0)).toBe(receipt?.vatCents);

    // Full refund: the card gets the money paid, the 200 Kummies come back.
    await call("POST", `/orders/${checkout.orderId}/cancel`, {}, { cookie });
    const [refund] = await handle.db.select().from(refunds).where(eq(refunds.orderId, checkout.orderId));
    expect(refund?.amountCents).toBe(paid?.totalCents);
    account = (await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount;
    expect(account.balance).toBe(250);
    expect(account.history[0]?.kind).toMatch(/restore|revoke/);
  });

  it("refuses Kummies for guests and reminds before the points expire", async () => {
    const add = await call("PUT", "/cart/lines", { variantId, qty, add: true });
    const cartCookie = add.cookies.find((c) => c.name === "kummie_cart");
    const guest = await call(
      "POST",
      "/checkout",
      {
        email: "guest@kummie.test",
        locale: "bg",
        address: ADDRESS,
        invoice: null,
        acceptTerms: true,
        kummiesBlocks: 1,
      },
      { cookie: `kummie_cart=${cartCookie?.value}` },
    );
    expect(guest.json().error).toBe("kummies_not_available");

    await deliver();
    const validUntil = kummiesValidUntil(earnedOn);
    expect(await sendKummiesReminders(handle.db, WEB, addDays(validUntil, -14))).toBe(1);
    const [mail] = await deliver();
    expect(mail?.to).toBe("ani@kummie.test");
    expect(mail?.subject).toBe("250 Kummies изтичат след 14 дни");
    expect(await sendKummiesReminders(handle.db, WEB, addDays(validUntil, -13))).toBe(0);
  });
  it("refunds a missing unit of a discounted order: the money paid to the card, its Kummies back", async () => {
    // A fresh 200 Kummies to spend, then an order of 2 units with 1 block (€5) off.
    await handle.db.insert(kummiesLedger).values({
      customerId,
      kind: "adjust",
      amount: 200,
      validUntil: kummiesValidUntil(today),
    });
    await call("PUT", "/cart/lines", { variantId, qty: 2 }, { cookie });
    const body = { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true, kummiesBlocks: 1 };
    const checkout = (await call("POST", "/checkout", body, { cookie })).json();
    const sessionId = decodeURIComponent(String(checkout.redirectUrl).split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    const before = (await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount;
    const [line] = await handle.db.select().from(orderLines).where(eq(orderLines.orderId, checkout.orderId));
    expect(line?.discountCents).toBe(500);
    const [paidOrder] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));

    // One of the two units never came from the supplier.
    await handle.db.insert(suppliers).values({ id: "sp", name: "Supplier" }).onConflictDoNothing();
    const [batch] = await handle.db
      .insert(batches)
      .values({ supplierId: "sp", status: "received", closesAt: new Date(), receivedAt: new Date() })
      .returning();
    const [batchLine] = await handle.db
      .insert(batchLines)
      .values({
        batchId: batch?.id ?? "",
        orderId: checkout.orderId,
        orderLineId: line?.id ?? "",
        supplierSku: "SP-K",
        description: "K",
        qty: 2,
        unitCostCents: 500,
        receivedQty: 1,
      })
      .returning();
    const [shortage] = await handle.db
      .insert(shortages)
      .values({
        batchId: batch?.id ?? "",
        batchLineId: batchLine?.id ?? "",
        orderId: checkout.orderId,
        orderLineId: line?.id ?? "",
        kind: "missing",
        qty: 1,
        dueOn: today,
      })
      .returning();
    const res = await app.inject({
      method: "POST",
      url: `/admin-api/hub/shortages/${shortage?.id}/refund`,
      payload: {},
      headers: { origin: ADMIN, cookie: staffCookie },
    });
    expect(res.statusCode).toBe(200);
    const [refund] = await handle.db.select().from(refunds).where(eq(refunds.orderId, checkout.orderId));
    // Half of what was paid for the line: (2 × price − €5) / 2.
    expect(refund?.amountCents).toBe(Math.round(((line?.lineTotalCents ?? 0) - 500) / 2));
    const after = (await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount;
    // 50 of the 100 Kummies used come back; the points this order earned are re-counted.
    const [o] = await handle.db.select().from(orders).where(eq(orders.id, checkout.orderId));
    expect(after.balance).toBe(before.balance + 50 - ((paidOrder?.kummies ?? 0) - (o?.kummies ?? 0)));
    const storno = (
      await handle.db.select().from(salesDocuments).where(eq(salesDocuments.orderId, checkout.orderId))
    ).find((d) => d.kind === "receipt_storno");
    expect(storno?.totalCents).toBe(-(refund?.amountCents ?? 0));
  });
});
