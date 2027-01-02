import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type {
  AdminArticle,
  ArticleInput,
  ArticleList,
  ArticleLookup,
  LoginResponse,
} from "@kummie/contracts";
import { and, eq, gte, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "../adapters/disk-storage";
import type { EmailAdapter } from "../adapters/email";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { articleRevisions, products, variants } from "../db/schema";
import { seed } from "../db/seed";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";

const jpeg = () =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 90, g: 40, b: 200 } } })
    .withExif({ IFD0: { Make: "Phone", Model: "Secret" } })
    .jpeg()
    .toBuffer();

describe.skipIf(!safe)("KUMMIE Magazine and Chingu Desk articles (D-087, D-088) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const storage = new MemoryStorage("http://api.test/media");
  const email: EmailAdapter = { name: "memory", send: async () => ({ messageId: "1", accepted: true }) };
  let staffCookie = "";
  let sku = "";

  const staff = (method: "GET" | "POST" | "PUT", path: string, payload?: unknown, contentType?: string) =>
    app.inject({
      method,
      url: path,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: {
        origin: ADMIN,
        cookie: staffCookie,
        ...(contentType ? { "content-type": contentType } : {}),
      },
    });
  const read = (path: string) => app.inject({ method: "GET", url: path, headers: { origin: WEB } });

  beforeAll(async () => {
    handle = createDatabase(url as string, 4);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    await seed(handle.db);
    const accounts = { db: handle.db, email, webUrl: WEB, allowedOrigins: [WEB], cookieSecure: false };
    app = buildApp({
      logger: false,
      checkDb: async () => "ok",
      accounts,
      media: storage,
      admin: {
        db: handle.db,
        secretBox: createSecretBox(randomBytes(32).toString("base64")),
        allowedOrigins: [ADMIN],
        cookieSecure: false,
        storage,
      },
    });
    const [row] = await handle.db
      .select({ sku: variants.sku })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(products.status, "published"), gte(variants.priceCents, 500)))
      .limit(1);
    sku = row?.sku ?? "";
    // The content role writes articles (D-087).
    await createStaff(handle.db, {
      email: "ed@kummie.test",
      name: "Ed",
      role: "content",
      password: PASSWORD,
    });
    const login = (
      await app.inject({
        method: "POST",
        url: "/admin-api/auth/login",
        payload: { email: "ed@kummie.test", password: PASSWORD },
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
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  it("publishes an article only in both languages, with live products, photos and lasting addresses", async () => {
    let article = (
      await staff("POST", "/admin-api/articles", { section: "magazine" })
    ).json() as AdminArticle;
    const id = article.id;
    expect(article.problems.map((p) => p.code)).toContain("missing_title");

    // Bulgarian only: not publishable (D-087).
    const bgOnly: ArticleInput = {
      title: { bg: "Как да пазиш фотокарти", en: "" },
      lead: { bg: "Джобове, протектори и класьори.", en: "" },
      body: { bg: `## Защо\nЗа да не се огъват.\n\n{{product:${sku}}}`, en: "" },
      slug: { bg: "kak-da-pazish-fotokarti", en: "" },
      coverImageId: null,
      coverAlt: { bg: "", en: "" },
    };
    article = (await staff("PUT", `/admin-api/articles/${id}`, bgOnly)).json() as AdminArticle;
    expect(article.problems).toEqual(
      expect.arrayContaining([
        { code: "missing_title", locale: "en" },
        { code: "missing_body", locale: "en" },
        { code: "missing_slug", locale: "en" },
      ]),
    );
    const refused = await staff("POST", `/admin-api/articles/${id}/publish`, { publishAt: null });
    expect(refused.json().error).toBe("article_has_problems");

    // A photo: stored without EXIF, inserted with a description in Bulgarian only.
    article = (
      await staff("POST", `/admin-api/articles/${id}/images`, await jpeg(), "image/jpeg")
    ).json() as AdminArticle;
    const imageId = article.images[0]?.id ?? "";
    const stored = [...storage.files.entries()].find(
      ([key]) => key.includes(imageId) && key.endsWith(".webp"),
    );
    expect((await sharp(Buffer.from(stored?.[1] ?? [])).metadata()).exif).toBeUndefined();

    const full: ArticleInput = {
      ...bgOnly,
      title: { bg: bgOnly.title.bg, en: "How to keep photocards" },
      lead: { bg: bgOnly.lead.bg, en: "Sleeves, toploaders and binders." },
      body: {
        bg: `${bgOnly.body.bg}\n\n![Класьор на бюро](image:${imageId})`,
        en: `## Why\nSo they do not bend.\n\n{{product:${sku}}}\n\n![](image:${imageId})\n\n{{product:NOPE-1}}`,
      },
      slug: { bg: "kak-da-pazish-fotokarti", en: "how-to-keep-photocards" },
    };
    article = (await staff("PUT", `/admin-api/articles/${id}`, full)).json() as AdminArticle;
    expect(article.problems).toEqual([
      { code: "image_alt", locale: "en", detail: imageId },
      { code: "unknown_sku", detail: "NOPE-1" },
    ]);
    full.body.en = `## Why\nSo they do not bend.\n\n{{product:${sku}}}\n\n![A binder on a desk](image:${imageId})`;
    article = (await staff("PUT", `/admin-api/articles/${id}`, full)).json() as AdminArticle;
    expect(article.problems).toEqual([]);
    expect(article.products[sku]?.priceCents).toBeGreaterThan(0);
    article = (
      await staff("POST", `/admin-api/articles/${id}/publish`, { publishAt: null })
    ).json() as AdminArticle;
    expect(article.live).toBe(true);

    // Readers: the list, the article with live product data and photos, the other language's address.
    const list = (await read("/articles?section=magazine&locale=bg")).json() as ArticleList;
    expect(list.items.map((a) => a.slug)).toEqual(["kak-da-pazish-fotokarti"]);
    expect(list.items[0]?.byline).toBe("Редакция KUMMIE");
    let found = (await read("/articles/magazine/kak-da-pazish-fotokarti?locale=bg")).json() as ArticleLookup;
    expect(found.article?.products[sku]).toMatchObject({ sku, available: true });
    expect(found.article?.images[imageId]?.alt.bg).toBe("Класьор на бюро");
    expect(found.article?.slugs).toEqual({ bg: "kak-da-pazish-fotokarti", en: "how-to-keep-photocards" });
    found = (await read("/articles/magazine/kak-da-pazish-fotokarti?locale=en")).json() as ArticleLookup;
    expect(found).toEqual({ article: null, redirectSlug: "how-to-keep-photocards" });
    expect((await read(`/articles?section=magazine&locale=en&sku=${sku}`)).json().items).toHaveLength(1);

    // A live article stays complete; a changed address keeps the old one working.
    const broken = await staff("PUT", `/admin-api/articles/${id}`, {
      ...full,
      title: { ...full.title, en: "" },
    });
    expect(broken.json().error).toBe("article_has_problems");
    await staff("PUT", `/admin-api/articles/${id}`, {
      ...full,
      slug: { ...full.slug, bg: "kak-se-pazyat-fotokarti" },
    });
    found = (await read("/articles/magazine/kak-da-pazish-fotokarti?locale=bg")).json() as ArticleLookup;
    expect(found.redirectSlug).toBe("kak-se-pazyat-fotokarti");
    expect(
      (await handle.db.select().from(articleRevisions).where(eq(articleRevisions.articleId, id))).length,
    ).toBeGreaterThanOrEqual(3);

    // Scheduled for later: not on the site yet.
    const later = (
      await staff("POST", "/admin-api/articles", { section: "magazine" })
    ).json() as AdminArticle;
    await staff("PUT", `/admin-api/articles/${later.id}`, {
      ...full,
      body: { bg: "Текст", en: "Text" },
      slug: { bg: "sledvasha", en: "next-one" },
    });
    const scheduled = (
      await staff("POST", `/admin-api/articles/${later.id}/publish`, {
        publishAt: new Date(Date.now() + 86_400_000).toISOString(),
      })
    ).json() as AdminArticle;
    expect(scheduled).toMatchObject({ status: "published", live: false });
    expect((await read("/articles/magazine/sledvasha?locale=bg")).statusCode).toBe(404);

    // Sent back with a note: gone for readers until it is published again, which clears the note.
    const live = "/articles/magazine/kak-se-pazyat-fotokarti?locale=bg";
    const sentBack = (
      await staff("POST", `/admin-api/articles/${id}/return`, { note: "Смени заглавието" })
    ).json() as AdminArticle;
    expect(sentBack).toMatchObject({ status: "draft", review: { note: "Смени заглавието", fixedAt: null } });
    expect((await read(live)).statusCode).toBe(404);
    const again = (
      await staff("POST", `/admin-api/articles/${id}/publish`, { publishAt: null })
    ).json() as AdminArticle;
    expect(again).toMatchObject({ live: true, review: null });
    expect((await read(live)).statusCode).toBe(200);

    // Taken off the site: gone for readers.
    await staff("POST", `/admin-api/articles/${id}/unpublish`, {});
    expect((await read("/articles/magazine/kak-se-pazyat-fotokarti?locale=bg")).statusCode).toBe(404);
  });

  it("keeps Chingu Desk free of pressure words and contact details, signed only Chingu Desk", async () => {
    const teen = (await staff("POST", "/admin-api/articles", { section: "teen" })).json() as AdminArticle;
    const input: ArticleInput = {
      title: { bg: "Първият ми албум", en: "My first album" },
      lead: { bg: "Какво има вътре.", en: "What is inside." },
      body: { bg: "Побързай! Пиши ми на fan@example.com", en: "Inside there is a booklet." },
      slug: { bg: "parviyat-mi-album", en: "my-first-album" },
      coverImageId: null,
      coverAlt: { bg: "", en: "" },
    };
    let article = (await staff("PUT", `/admin-api/articles/${teen.id}`, input)).json() as AdminArticle;
    expect(article.problems).toEqual([
      { code: "teen_pressure", locale: "bg", detail: "побързай" },
      { code: "teen_contact", locale: "bg", detail: "fan@example.com" },
    ]);
    expect(article.byline).toBe("Chingu Desk");
    article = (
      await staff("PUT", `/admin-api/articles/${teen.id}`, {
        ...input,
        body: { bg: "Вътре има книжка.", en: "Inside there is a booklet." },
      })
    ).json() as AdminArticle;
    await staff("POST", `/admin-api/articles/${teen.id}/publish`, { publishAt: null });
    const list = (await read("/articles?section=teen&locale=en")).json() as ArticleList;
    // No date for Chingu Desk (no schedule of the young contributor).
    expect(list.items[0]).toMatchObject({ byline: "Chingu Desk", publishedAt: null, slug: "my-first-album" });
  });
});
