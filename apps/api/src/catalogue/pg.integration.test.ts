import { resolve } from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { productCompliance, products, supplierOffers, suppliers, variants } from "../db/schema";
import { seed } from "../db/seed";
import { createPgCatalogueRepository } from "./pg-repository";
import { publishProduct, PublishBlockedError } from "./publish";

/**
 * Runs against a real PostgreSQL only when TEST_DATABASE_URL points to a database whose name ends in
 * "_test" (CI service container, or the owner's local `kummie_test`). The database is wiped first —
 * the name check makes sure that never happens to a real database.
 */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

describe.skipIf(!safe)("catalogue on PostgreSQL", () => {
  let handle: DatabaseHandle;

  beforeAll(async () => {
    handle = createDatabase(url as string, 2);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
  });

  afterAll(async () => {
    await handle?.close();
  });

  it("seeds reference data and publishes the demo products through the gate", async () => {
    const first = await seed(handle.db);
    expect(first).toMatchObject({ groups: 99, categories: 7, products: 10, created: 10 });
    const again = await seed(handle.db);
    expect(again.created).toBe(0);
  });

  it("lists and filters published products with the lowest variant price", async () => {
    const repo = createPgCatalogueRepository(handle.db, "/media");
    const all = await repo.listProducts({ page: 1, pageSize: 24 });
    expect(all.total).toBe(10);
    const albums = await repo.listProducts({ cat: "albums", page: 1, pageSize: 24 });
    expect(albums.items.map((p) => p.slug).toSorted()).toEqual([
      "demo-album-enhypen",
      "demo-album-ive",
      "demo-album-skz",
    ]);
    const limited = await repo.listProducts({ limited: true, page: 1, pageSize: 24 });
    expect(limited.items.map((p) => [p.slug, p.stateBadge])).toEqual([["kum-toploader", "LIMITED"]]);
    const search = await repo.listProducts({ q: "stray", page: 1, pageSize: 24 });
    expect(search.items.map((p) => p.slug).toSorted()).toEqual(["demo-album-skz", "demo-lightstick"]);
    const wildcard = await repo.listProducts({ q: "%", page: 1, pageSize: 24 });
    expect(wildcard.total).toBe(0);
  });

  it("sorts by price, hides what cannot be bought and lists the groups with products (D20)", async () => {
    const repo = createPgCatalogueRepository(handle.db, "/media");
    const prices = async (sort: "price_asc" | "price_desc") =>
      (await repo.listProducts({ sort, page: 1, pageSize: 24 })).items.map((p) => p.priceCents);
    const up = await prices("price_asc");
    expect(up).toEqual(up.toSorted((a, b) => a - b));
    expect(await prices("price_desc")).toEqual(up.toReversed());

    const [variant] = await handle.db.select().from(variants).where(eq(variants.sku, "DEMO-ALBUM-SKZ-1"));
    await handle.db.insert(suppliers).values({ id: "stock-test", name: "Stock test" });
    await handle.db.insert(supplierOffers).values({
      variantId: variant?.id ?? "",
      supplierId: "stock-test",
      supplierSku: "X",
      unitCostCents: 500,
      active: false,
    });
    const buyable = await repo.listProducts({ inStock: true, page: 1, pageSize: 24 });
    expect(buyable.total).toBe(9);
    expect(buyable.items.map((p) => p.slug)).not.toContain("demo-album-skz");

    // The price on the card: the lowest among versions that can be bought now, "от" when they differ.
    const album = async () => {
      const card = (await repo.getProduct("demo-album-skz")) ?? undefined;
      return [card?.priceCents, card?.priceVaries];
    };
    expect(await album()).toEqual([1800, false]); // nothing can be bought: all versions count
    const added = await handle.db
      .insert(variants)
      .values(
        [2200, 2500].map((priceCents, i) => ({
          productId: variant?.productId ?? "",
          version: `Ver. ${i}`,
          sku: `PRICE-${i}`,
          priceCents,
          position: i + 5,
          active: true,
        })),
      )
      .returning({ id: variants.id });
    expect(await album()).toEqual([2200, true]); // the sold-out 18 € version no longer sets the price
    await handle.db.delete(variants).where(eq(variants.id, added[1]?.id ?? ""));
    expect(await album()).toEqual([2200, false]);
    await handle.db.delete(variants).where(eq(variants.id, added[0]?.id ?? ""));
    await handle.db.delete(supplierOffers).where(eq(supplierOffers.supplierId, "stock-test"));
    await handle.db.delete(suppliers).where(eq(suppliers.id, "stock-test"));

    const groups = await repo.listGroups({ withProducts: true });
    expect(groups.map((g) => g.id)).toContain("stray-kids");
    expect(groups.length).toBeLessThan(11);
    expect(await repo.listGroups()).toHaveLength(99);
  });

  it("returns the product page data", async () => {
    const repo = createPgCatalogueRepository(handle.db, "/media");
    const product = await repo.getProduct("demo-album-skz");
    expect(product?.priceCents).toBe(1800);
    expect(product?.compliance.returnExceptions).toHaveLength(1);
    expect(product?.variants[0]?.sku).toBe("DEMO-ALBUM-SKZ-1");
    expect(await repo.getProduct("nope")).toBeNull();
  });

  it("refuses to publish a product without its GPSR fields", async () => {
    const [draft] = await handle.db
      .insert(products)
      .values({
        slug: "draft-without-data",
        title: "Draft",
        subcategoryId: "binders",
        sourcing: "KUMMIE_ORIGINAL",
      })
      .returning({ id: products.id });
    const id = draft?.id as string;
    const error = await publishProduct(handle.db, id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PublishBlockedError);
    expect((error as PublishBlockedError).missing).toContain("manufacturer");

    const [variant] = await handle.db
      .insert(variants)
      .values({ productId: id, version: "A5", sku: "DRAFT-1", priceCents: 1000 })
      .returning({ id: variants.id });
    await handle.db.insert(productCompliance).values({
      productId: id,
      dispatchEstimateBg: "3–5 дни",
      dispatchEstimateEn: "3–5 days",
      deliveryRegions: ["BG"],
      manufacturer: "KUMMIE Originals",
      euResponsiblePerson: "СГ Корпорейшън ЕООД",
      safetyNone: true,
      returnExceptionsNone: true,
    });
    // D-063: still blocked until a supplier offers it.
    const noOffer = await publishProduct(handle.db, id).catch((e: unknown) => e);
    expect((noOffer as PublishBlockedError).missing).toEqual(["supplierOffer"]);
    await handle.db.insert(suppliers).values({ id: "kmoon", name: "K-Moon" });
    await handle.db.insert(supplierOffers).values({
      variantId: variant?.id ?? "",
      supplierId: "kmoon",
      supplierSku: "KM-DRAFT-1",
      unitCostCents: 400,
      active: false,
    });
    await publishProduct(handle.db, id);
    // Every supplier says "none": published, but shown as out of stock.
    const repo = createPgCatalogueRepository(handle.db, "/media");
    expect((await repo.getProduct("draft-without-data"))?.variants[0]?.available).toBe(false);
    const [row] = await handle.db
      .select({ status: products.status })
      .from(products)
      .where(eq(products.id, id));
    expect(row?.status).toBe("published");
  });

  it("never stores a zero price", async () => {
    const [p] = await handle.db.select({ id: products.id }).from(products).limit(1);
    await expect(
      handle.db
        .insert(variants)
        .values({ productId: p?.id as string, version: "x", sku: "ZERO", priceCents: 0 }),
    ).rejects.toThrow();
  });
});
