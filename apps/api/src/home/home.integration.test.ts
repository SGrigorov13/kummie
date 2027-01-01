import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { addDays, businessDay } from "@kummie/core";
import type { AdminHome, Category, HomePage, LoginResponse } from "@kummie/contracts";
import { eq, inArray, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "../adapters/disk-storage";
import type { EmailAdapter } from "../adapters/email";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createPgCatalogueRepository } from "../catalogue/pg-repository";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { articles, comebacks, groups, pollOptions, polls, products, settings } from "../db/schema";
import { seed } from "../db/seed";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);
const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "staff-test-Passw0rd!";
const email: EmailAdapter = { name: "file", send: async () => ({ messageId: "1", accepted: true }) };
const both = (text: string) => ({ bg: text, en: `${text} en` });
const day = (n: number) => addDays(businessDay(new Date()), n);

describe.skipIf(!safe)("home page on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const storage = new MemoryStorage("http://api.test/media");
  let cookie = "";

  const home = async (locale = "bg") =>
    (await app.inject({ method: "GET", url: `/home?locale=${locale}` })).json() as HomePage;
  const staff = (method: "GET" | "PUT" | "POST" | "DELETE", path: string, payload?: object, type?: string) =>
    app.inject({
      method,
      url: path,
      ...(payload ? { payload } : {}),
      headers: { origin: ADMIN, cookie, ...(type ? { "content-type": type } : {}) },
    });
  const save = async (patch: Partial<AdminHome>) => {
    const { referralImage: _photo, ...current } = (await staff("GET", "/admin-api/home")).json() as AdminHome;
    const { referralImage: _ignored, ...input } = { ...current, referralImage: null, ...patch };
    return staff("PUT", "/admin-api/home", input);
  };
  const kinds = (page: HomePage) => page.heroCards.map((c) => c.kind);

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    app = buildApp({
      logger: false,
      checkDb: async () => "ok",
      catalogue: createPgCatalogueRepository(handle.db, "http://api.test/media"),
      media: storage,
      accounts: { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false },
      admin: {
        db: handle.db,
        secretBox: createSecretBox(randomBytes(32).toString("base64")),
        allowedOrigins: [ADMIN],
        cookieSecure: false,
        storage,
      },
    });
    await createStaff(handle.db, { email: "h@kummie.test", name: "H", role: "content", password: PASSWORD });
    const login = (
      await staff("POST", "/admin-api/auth/login", { email: "h@kummie.test", password: PASSWORD })
    ).json() as LoginResponse;
    if (login.step !== "enroll") throw new Error("expected enrolment");
    const enrolled = await staff("POST", "/admin-api/auth/enroll", {
      challenge: login.challenge,
      code: totpCode(login.secret, timeStep()),
    });
    cookie = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("shows only what exists: no articles, events, polls or checked groups yet", async () => {
    await handle.db.update(groups).set({ editorialCheck: true });
    const page = await home();
    expect(kinds(page)).toEqual(["product", "referral"]);
    const pick = page.heroCards[0];
    expect(pick?.kind === "product" && pick.product.sourcing).toBe("KUMMIE_ORIGINAL");
    expect(page).toMatchObject({ shopHidden: false, comebacks: [], articles: [], poll: null, groups: [] });
    expect(page.products).toHaveLength(4);
  });

  it("offers “Limited” only while a limited product is published", async () => {
    expect((await home()).hasLimited).toBe(true);
    const limited = await handle.db
      .update(products)
      .set({ isLimited: false })
      .where(eq(products.isLimited, true))
      .returning({ id: products.id });
    expect((await home()).hasLimited).toBe(false);
    await handle.db
      .update(products)
      .set({ isLimited: true })
      .where(
        inArray(
          products.id,
          limited.map((p) => p.id),
        ),
      );
  });

  it("fills the sides with articles, then a pre-order, and follows the admin's pins", async () => {
    const now = Date.now();
    await handle.db.insert(articles).values(
      [1, 2, 3, 4].map((n) => ({
        section: "magazine" as const,
        slugBg: `statia-${n}`,
        slugEn: `article-${n}`,
        title: both(`Статия ${n}`),
        status: "published" as const,
        publishAt: new Date(now - n * 86_400_000),
      })),
    );
    let page = await home();
    expect(kinds(page)).toEqual(["product", "referral", "article"]);
    expect(page.articles.map((a) => a.title)).toEqual(["Статия 1", "Статия 2", "Статия 3"]);

    const [group] = await handle.db.select({ id: groups.id }).from(groups).limit(1);
    const groupId = group?.id ?? "";
    await handle.db.update(groups).set({ editorialCheck: false }).where(eq(groups.id, groupId));
    const entry = (kind: "album" | "preorder", date: string) => ({
      groupId,
      kind,
      title: both(kind),
      date,
      sourceName: "Agency",
      sourceUrl: "https://example.com",
      status: "published" as const,
    });
    const rows = await handle.db
      .insert(comebacks)
      .values([
        entry("preorder", day(-3)),
        entry("album", day(2)),
        entry("preorder", day(5)),
        entry("album", day(9)),
      ])
      .returning({ id: comebacks.id });
    page = await home("en");
    const event = page.heroCards[2];
    expect(event?.kind === "event" && event.event.title).toBe("preorder en");
    expect(page.comebacks.map((c) => c.date)).toEqual([day(2), day(5), day(9)]);
    expect(page.groups.map((g) => g.id)).toEqual([groupId]);

    const slugs = page.products.map((p) => p.slug);
    const pinned = slugs[3] ?? "";
    expect(
      (await save({ pickSlug: pinned, eventId: rows[3]?.id ?? null, productSlugs: [slugs[2] ?? ""] }))
        .statusCode,
    ).toBe(200);
    page = await home();
    const [pick, , pinnedEvent] = page.heroCards;
    expect(pick?.kind === "product" && pick.product.slug).toBe(pinned);
    expect(pinnedEvent?.kind === "event" && pinnedEvent.event.date).toBe(day(9));
    expect(page.products[0]?.slug).toBe(slugs[2]);
    expect(new Set(page.products.map((p) => p.slug)).size).toBe(4);
  });

  it("takes the referral card's text and photo from the admin and deletes the old photo", async () => {
    await save({ referralText: both("Покани приятел"), referralAlt: both("Фенове") });
    const jpeg = () =>
      sharp({ create: { width: 800, height: 1000, channels: 3, background: "#5b14e5" } })
        .jpeg()
        .toBuffer();
    expect(
      (await staff("POST", "/admin-api/home/referral-photo", await jpeg(), "image/jpeg")).statusCode,
    ).toBe(200);
    const files = [...storage.files.keys()];
    await staff("POST", "/admin-api/home/referral-photo", await jpeg(), "image/jpeg");
    expect(files.some((key) => storage.files.has(key))).toBe(false);
    const card = (await home("en")).heroCards[1];
    expect(card).toMatchObject({
      kind: "referral",
      text: "Покани приятел en",
      image: { width: 800, alt: { bg: "Фенове" } },
    });
    // Saving the choices again keeps the photo.
    await save({ pickSlug: null });
    expect((await home()).heroCards[1]).toMatchObject({ image: { width: 800 } });
    await staff("DELETE", "/admin-api/home/referral-photo");
    expect((await home()).heroCards[1]).toMatchObject({ image: null });
    expect(storage.files.size).toBe(0);
  });

  it("answers in Romanian, with English articles and comebacks (D-115)", async () => {
    await save({ referralText: { ...both("Покани приятел"), ro: "Invită un prieten" } });
    const page = await home("ro");
    expect(page.heroCards[1]).toMatchObject({ kind: "referral", text: "Invită un prieten" });
    expect(page.articles[0]?.title).toBe("Статия 1 en");
    expect(page.comebacks[0]?.title).toBe("album en");
    // Without a Romanian text the card shows its standard Romanian one, never the English one.
    await save({ referralText: both("Покани приятел") });
    expect((await home("ro")).heroCards[1]).toMatchObject({ text: null });
    await save({ referralText: null });
    const list = (await app.inject({ method: "GET", url: "/catalogue/categories" })).json() as {
      items: Category[];
    };
    expect(list.items.find((c) => c.id === "albums")?.ro).toBe("Albume");
  });

  it("shows the newest open poll", async () => {
    const hour = 3_600_000;
    const at = (h: number) => new Date(Date.now() + h * hour);
    const rows = await handle.db
      .insert(polls)
      .values([
        { question: both("Затворена"), opensAt: at(-9), closesAt: at(-1), status: "published" },
        { question: both("Отворена"), opensAt: at(-2), closesAt: at(5), status: "published" },
      ])
      .returning({ id: polls.id });
    await handle.db
      .insert(pollOptions)
      .values(
        rows.flatMap((p) =>
          [0, 1].map((position) => ({ pollId: p.id, position, label: both(`${position}`) })),
        ),
      );
    expect((await home()).poll).toMatchObject({ question: "Отворена", voted: null, totalVotes: null });
  });

  it("with a hidden shop turns the pick into an article and keeps the referral card (D-103)", async () => {
    await handle.db.insert(settings).values({
      key: "shop_visibility",
      value: { hidden: true, changedAt: null, changedBy: null },
    });
    const page = await home();
    expect(kinds(page)).toEqual(["article", "referral", "event"]);
    expect(page).toMatchObject({ shopHidden: true, hasLimited: false, products: [] });
    expect(JSON.stringify(page)).not.toContain("priceCents");
  });
});
