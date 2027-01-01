import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { LoginResponse, MarginReport, OrderDetail, PackingSlip, PackQueue } from "@kummie/contracts";
import { businessDay, landedCosts, lineMargin } from "@kummie/core";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakeCarrier } from "../adapters/fake-carrier";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { FileSupplierAdapter } from "../adapters/fake-supplier";
import { accountJobHandlers } from "../accounts/erasure";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import {
  batches,
  batchLines,
  orderLines,
  orders,
  parcelLines,
  parcels,
  products,
  settings,
  shortages,
  suppliers,
  variants,
} from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";
import { trackParcels, type OperationsDeps } from "./service";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const STAFF_PASSWORD = "staff-test-Passw0rd!";
const DAY = 86_400_000;
const ADDRESS = {
  name: "Мила Димова",
  line1: "ул. Цар Симеон 9",
  line2: null,
  city: "Бургас",
  postcode: "8000",
  country: "BG",
  phone: "+359 888 333 444",
};

describe.skipIf(!safe)("Split shipments (D-073) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  let poDir = "";
  let operations: OperationsDeps;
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
  let clock = new Date();

  const call = (
    method: "GET" | "POST" | "PUT",
    path: string,
    payload?: unknown,
    staff = false,
    cookie = "",
  ) =>
    app.inject({
      method,
      url: path,
      remoteAddress: `10.7.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: staff
        ? { origin: ADMIN, cookie: staffCookie }
        : { origin: WEB, ...(cookie ? { cookie } : {}) },
    });
  const deliver = async () => {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
  };
  const status = async (id: string) =>
    (await handle.db.select({ s: orders.status }).from(orders).where(eq(orders.id, id)))[0]?.s;

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    await handle.db.insert(settings).values({
      key: "operations",
      value: { hub: { name: "Пункт", line1: "ул. Пункт 1", city: "София", postcode: "1000" } },
    });
    poDir = await mkdtemp(join(tmpdir(), "kummie-split-"));
    const accounts = { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false };
    const shop = { ...accounts, payments: fake, fakePayments: fake, mediaBaseUrl: "http://localhost/media" };
    operations = {
      db: handle.db,
      webUrl: WEB,
      supplier: new FileSupplierAdapter(poDir),
      carriers: [new FakeCarrier(() => clock)],
    };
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
        operations,
      },
    });
    await createStaff(handle.db, {
      email: "hub@kummie.test",
      name: "Hub",
      role: "admin",
      password: STAFF_PASSWORD,
    });
    const login = (
      await call(
        "POST",
        "/admin-api/auth/login",
        { email: "hub@kummie.test", password: STAFF_PASSWORD },
        true,
      )
    ).json() as LoginResponse;
    if (login.step !== "enroll") throw new Error("expected enrolment");
    const enrolled = await call(
      "POST",
      "/admin-api/auth/enroll",
      { challenge: login.challenge, code: totpCode(login.secret, timeStep()) },
      true,
    );
    staffCookie = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
    if (poDir) await rm(poDir, { recursive: true, force: true });
  });

  it("ships the part that waited more than 3 days, then the rest, and delivers with the last parcel", async () => {
    // Two products from two batches: one already at the hub, one still on its way.
    const two = await handle.db
      .select({ id: variants.id, sku: variants.sku, productId: variants.productId })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(products.status, "published"))
      .limit(20);
    const picked = two
      .filter((v, i, all) => all.findIndex((x) => x.productId === v.productId) === i)
      .slice(0, 2);
    let cookie = "";
    for (const v of picked) {
      const res = await call("PUT", "/cart/lines", { variantId: v.id, qty: 1, add: true }, false, cookie);
      const c = res.cookies.find((x) => x.name === "kummie_cart");
      if (c) cookie = `kummie_cart=${c.value}`;
    }
    const checkout = (
      await call(
        "POST",
        "/checkout",
        { email: "mila@kummie.test", locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true },
        false,
        cookie,
      )
    ).json() as { orderId: string; orderKey: string; redirectUrl: string; number: string };
    const sessionId = decodeURIComponent(checkout.redirectUrl.split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    const id = checkout.orderId;
    const lines = await handle.db
      .select()
      .from(orderLines)
      .where(eq(orderLines.orderId, id))
      .orderBy(orderLines.position);
    const [first, second] = lines;
    if (!first || !second) throw new Error("expected two lines");

    await handle.db.insert(suppliers).values({ id: "sp", name: "Supplier" });
    const [early] = await handle.db
      .insert(batches)
      .values({
        supplierId: "sp",
        status: "received",
        closesAt: new Date(),
        receivedAt: new Date(Date.now() - 2 * DAY),
      })
      .returning();
    const [late] = await handle.db
      .insert(batches)
      .values({ supplierId: "sp", status: "shipped", closesAt: new Date(), poReference: "PO-2026-0099" })
      .returning();
    await handle.db.insert(batchLines).values([
      {
        batchId: early?.id ?? "",
        orderId: id,
        orderLineId: first.id,
        supplierSku: "SP-A",
        description: "A",
        qty: 1,
        unitCostCents: 500,
        receivedQty: 1,
      },
      {
        batchId: late?.id ?? "",
        orderId: id,
        orderLineId: second.id,
        supplierSku: "SP-B",
        description: "B",
        qty: 1,
        unitCostCents: 500,
        receivedQty: 0,
      },
    ]);
    await handle.db.update(orders).set({ status: "supplier_shipped" }).where(eq(orders.id, id));

    // 2 days at the hub: it waits for the rest.
    let queue = (await call("GET", "/admin-api/hub/packing", undefined, true)).json() as PackQueue;
    expect(queue.items.find((o) => o.id === id)).toBeUndefined();

    // 4 days: the part that is here goes alone.
    await handle.db
      .update(batches)
      .set({ receivedAt: new Date(Date.now() - 4 * DAY) })
      .where(eq(batches.id, early?.id ?? ""));
    queue = (await call("GET", "/admin-api/hub/packing", undefined, true)).json() as PackQueue;
    const part = queue.items.find((o) => o.id === id);
    expect(part).toMatchObject({
      partial: true,
      status: "received_at_hub",
      lines: [{ sku: first.sku, qty: 1 }],
    });
    const slip = (
      await call("GET", `/admin-api/hub/orders/${id}/packing-slip`, undefined, true)
    ).json() as PackingSlip;
    expect(slip.lines).toEqual([expect.objectContaining({ sku: first.sku, qty: 1 })]);
    const wrong = await call(
      "POST",
      `/admin-api/hub/orders/${id}/pack`,
      {
        items: [
          { sku: first.sku, qty: 1 },
          { sku: second.sku, qty: 1 },
        ],
        weightGrams: 400,
      },
      true,
    );
    expect(wrong.statusCode).toBe(422);
    queue = (
      await call(
        "POST",
        `/admin-api/hub/orders/${id}/pack`,
        { items: [{ sku: first.sku, qty: 1 }], weightGrams: 400 },
        true,
      )
    ).json() as PackQueue;
    expect(await status(id)).toBe("supplier_shipped");
    const firstParcel = queue.items.find((o) => o.id === id)?.parcel;
    expect(firstParcel).not.toBeNull();
    await deliver();
    expect(
      (await call("POST", "/admin-api/hub/handover", { trackingNumber: firstParcel?.trackingNumber }, true))
        .statusCode,
    ).toBe(200);
    expect(await status(id)).toBe("supplier_shipped");
    const mails = await deliver();
    const partial = mails.find((m) => m.subject === `Част от поръчка ${checkout.number} пътува`);
    expect(partial?.text).toContain(first.title);
    expect(partial?.text).toContain(firstParcel?.trackingNumber ?? "-");

    // The first parcel is delivered; the order still waits for its second part.
    clock = new Date(Date.now() + 2 * DAY);
    expect(await trackParcels(operations, clock)).toBeGreaterThan(0);
    expect(await status(id)).toBe("supplier_shipped");

    // The rest arrives: it is packed as the last parcel, and the order moves on with it.
    await call(
      "PUT",
      `/admin-api/hub/batches/${late?.id}/received`,
      { supplierSku: "SP-B", receivedQty: 1 },
      true,
    );
    await call("POST", `/admin-api/hub/batches/${late?.id}/done`, {}, true);
    expect(await status(id)).toBe("received_at_hub");
    queue = (await call("GET", "/admin-api/hub/packing", undefined, true)).json() as PackQueue;
    expect(queue.items.find((o) => o.id === id)).toMatchObject({
      partial: false,
      lines: [{ sku: second.sku, qty: 1 }],
    });
    queue = (
      await call(
        "POST",
        `/admin-api/hub/orders/${id}/pack`,
        { items: [{ sku: second.sku, qty: 1 }], weightGrams: 300 },
        true,
      )
    ).json() as PackQueue;
    expect(await status(id)).toBe("packed");
    const lastParcel = queue.items.find((o) => o.id === id)?.parcel;
    await call("POST", "/admin-api/hub/handover", { trackingNumber: lastParcel?.trackingNumber }, true);
    expect(await status(id)).toBe("handed_to_carrier");
    clock = new Date(Date.now() + 4 * DAY);
    await trackParcels(operations, clock);
    expect(await status(id)).toBe("delivered");

    const inside = await handle.db.select().from(parcelLines);
    expect(inside.map((p) => p.qty)).toEqual([1, 1]);
    const detail = (
      await app.inject({
        method: "GET",
        url: `/orders/${id}`,
        headers: { origin: WEB, "x-order-key": checkout.orderKey },
      })
    ).json() as OrderDetail;
    expect(detail.parcels.map((p) => p.lines.map((l) => l.title))).toEqual([[first.title], [second.title]]);
  });
  it("spreads the shipment's costs and reports the month's margin (D-074)", async () => {
    const products2 = await handle.db
      .select({ id: variants.id, productId: variants.productId })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(products.status, "published"))
      .limit(20);
    const picked = products2
      .filter((v, i, all) => all.findIndex((x) => x.productId === v.productId) === i)
      .slice(0, 2);
    let cookie = "";
    for (const v of picked) {
      const res = await call("PUT", "/cart/lines", { variantId: v.id, qty: 1, add: true }, false, cookie);
      const c = res.cookies.find((x) => x.name === "kummie_cart");
      if (c) cookie = `kummie_cart=${c.value}`;
    }
    const checkout = (
      await call(
        "POST",
        "/checkout",
        { email: "mila@kummie.test", locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true },
        false,
        cookie,
      )
    ).json() as { orderId: string; redirectUrl: string; number: string };
    const sessionId = decodeURIComponent(checkout.redirectUrl.split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    const lines = await handle.db
      .select()
      .from(orderLines)
      .where(eq(orderLines.orderId, checkout.orderId))
      .orderBy(orderLines.position);
    const [batch] = await handle.db
      .insert(batches)
      .values({ supplierId: "sp", status: "shipped", closesAt: new Date(), poReference: "PO-2026-0100" })
      .returning();
    const inserted = await handle.db
      .insert(batchLines)
      .values(
        lines.map((l, i) => ({
          batchId: batch?.id ?? "",
          orderId: checkout.orderId,
          orderLineId: l.id,
          supplierSku: `SP-M${i}`,
          description: l.title,
          qty: 1,
          unitCostCents: i === 0 ? 1100 : 800,
        })),
      )
      .returning();

    const costs = { transportCents: 500, dutyCents: 0, otherCents: 100 };
    const saved = await call("PUT", `/admin-api/batches/${batch?.id}/costs`, costs, true);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().costs).toEqual(costs);

    const today = businessDay(new Date());
    const [year, month] = today.split("-").map(Number) as [number, number];
    const report = (
      await call("GET", `/admin-api/reports/margin?year=${year}&month=${month}`, undefined, true)
    ).json() as MarginReport;
    const landed = landedCosts(
      inserted.map((b) => ({ id: b.id, qty: b.qty, unitCostCents: b.unitCostCents })),
      600,
    );
    const expected = lines.map((l, i) =>
      lineMargin({
        qty: l.qty,
        refundedQty: l.refundedQty,
        lineTotalCents: l.lineTotalCents,
        vatCents: l.vatCents,
        landedCents: landed.get(inserted[i]?.id ?? "") ?? null,
      }),
    );
    expect(
      report.rows.filter((r) => r.orderNumber === checkout.number).map((r) => [r.costCents, r.marginCents]),
    ).toEqual(expected.map((e) => [e.costCents, e.marginCents]));
    const order = report.byOrder.find((o) => o.orderNumber === checkout.number);
    expect(order?.costCents).toBe(1100 + 800 + 600);
    expect(order?.revenueCents).toBe(expected.reduce((s, e) => s + e.revenueCents, 0));
    const csv = await call(
      "GET",
      `/admin-api/reports/margin.csv?year=${year}&month=${month}`,
      undefined,
      true,
    );
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain(`${checkout.number};${today};`);
    expect((await call("GET", `/admin-api/reports/margin?year=${year}&month=${month}`)).statusCode).toBe(401);
  });

  it("lets the order follow the part already sent when the rest is refunded instead", async () => {
    // 2 units ordered, 1 counted at the hub 5 days ago, 1 never came (a shortage).
    const [variant] = await handle.db
      .select({ id: variants.id, sku: variants.sku })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(products.status, "published"))
      .limit(1);
    const added = await call("PUT", "/cart/lines", { variantId: variant?.id, qty: 2, add: true });
    const cart = added.cookies.find((x) => x.name === "kummie_cart");
    const checkout = (
      await call(
        "POST",
        "/checkout",
        { email: "mila@kummie.test", locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true },
        false,
        `kummie_cart=${cart?.value}`,
      )
    ).json() as { orderId: string; redirectUrl: string };
    const sessionId = decodeURIComponent(checkout.redirectUrl.split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    const id = checkout.orderId;
    const [line] = await handle.db.select().from(orderLines).where(eq(orderLines.orderId, id));
    const [batch] = await handle.db
      .insert(batches)
      .values({
        supplierId: "sp",
        status: "received",
        closesAt: new Date(),
        receivedAt: new Date(Date.now() - 5 * DAY),
      })
      .returning();
    const [batchLine] = await handle.db
      .insert(batchLines)
      .values({
        batchId: batch?.id ?? "",
        orderId: id,
        orderLineId: line?.id ?? "",
        supplierSku: "SP-C",
        description: "C",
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
        orderId: id,
        orderLineId: line?.id ?? "",
        kind: "missing",
        qty: 1,
        dueOn: "2026-01-01",
      })
      .returning();
    await handle.db.update(orders).set({ status: "supplier_shipped" }).where(eq(orders.id, id));

    // The unit that is here goes ahead and is handed to the courier.
    const queue = (
      await call(
        "POST",
        `/admin-api/hub/orders/${id}/pack`,
        { items: [{ sku: variant?.sku, qty: 1 }], weightGrams: 300 },
        true,
      )
    ).json() as PackQueue;
    const parcel = queue.items.find((o) => o.id === id)?.parcel;
    await call("POST", "/admin-api/hub/handover", { trackingNumber: parcel?.trackingNumber }, true);
    expect(await status(id)).toBe("supplier_shipped");

    // The missing unit is refunded: nothing is left to pack, so the order follows its parcel.
    expect((await call("POST", `/admin-api/hub/shortages/${shortage?.id}/refund`, {}, true)).statusCode).toBe(
      200,
    );
    expect(await status(id)).toBe("handed_to_carrier");
    const after = (await call("GET", "/admin-api/hub/packing", undefined, true)).json() as PackQueue;
    expect(after.items.find((o) => o.id === id)).toBeUndefined();
    clock = new Date(Date.now() + 10 * DAY);
    await trackParcels(operations, clock);
    expect(await status(id)).toBe("delivered");
    const [sent] = await handle.db.select().from(parcels).where(eq(parcels.orderId, id));
    expect(sent?.status).toBe("delivered");
  });
});
