import { resolve } from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStaff } from "../admin/staff-cli";
import { publishArticle, returnArticle, saveArticle } from "../articles/service";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { publishTour, saveTour, withdrawTour } from "../concerts/service";
import { articles, groups, jobs, products, tourDates, tours } from "../db/schema";
import { returnGroup, saveGroup } from "../groups/service";
import { readContent, type Content } from "./files";
import { importContent } from "./import";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

describe.skipIf(!safe)("prepared content arrives in the admin for approval (D11) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let content: Content;
  let staffId = "";

  beforeAll(async () => {
    handle = createDatabase(url as string, 2);
    await handle.db.execute(sql`drop schema if exists public cascade`);
    await handle.db.execute(sql`drop schema if exists drizzle cascade`);
    await handle.db.execute(sql`create schema public`);
    await migrate(handle.db, { migrationsFolder: resolve(import.meta.dirname, "../../drizzle") });
    content = await readContent(resolve(import.meta.dirname, "../../content"));
    staffId = await createStaff(handle.db, {
      email: "ed@kummie.test",
      name: "Ed",
      role: "content",
      password: "a long test-only password",
    });
  });
  afterAll(() => handle?.close());

  const bySlug = async (slug: string) => {
    const [row] = await handle.db.select().from(articles).where(eq(articles.slugBg, slug));
    if (!row) throw new Error(`no article ${slug}`);
    return row;
  };
  const group = async (id: string) => {
    const [row] = await handle.db.select().from(groups).where(eq(groups.id, id));
    if (!row) throw new Error(`no group ${id}`);
    return row;
  };
  const inputOf = (row: typeof articles.$inferSelect, title: string) => ({
    title: { ...row.title, bg: title },
    lead: row.lead,
    body: row.body,
    slug: { bg: row.slugBg, en: row.slugEn },
    coverImageId: null,
    coverAlt: row.coverAlt,
  });

  it("fills an empty database with drafts and unconfirmed groups only, and no demo products", async () => {
    const result = await importContent(handle.db, content);
    expect(result.articles.created).toBe(15);
    expect(result.groups.created).toBe(99);
    expect(result.tours.created).toBe(content.tours.length);
    expect((await handle.db.select().from(tours)).every((r) => r.status === "draft")).toBe(true);
    const rows = await handle.db.select().from(articles);
    expect(rows.every((a) => a.status === "draft" && a.publishAt === null)).toBe(true);
    const all = await handle.db.select().from(groups);
    expect(all.every((g) => g.editorialCheck)).toBe(true);
    expect((await group("aespa")).members).toEqual(["Karina", "Giselle", "Winter", "Ningning"]);
    expect(await handle.db.select().from(products)).toHaveLength(0);
  });

  it("changes nothing when it runs again", async () => {
    const result = await importContent(handle.db, content);
    expect(result).toEqual({
      articles: { created: 0, updated: 0, kept: 15 },
      groups: { created: 0, updated: 0, kept: 99 },
      tours: { created: 0, updated: 0, kept: content.tours.length },
    });
  });

  it("brings corrections to untouched entries and leaves everything staff worked on", async () => {
    const edited = await bySlug("kakvo-e-fotokarta");
    await saveArticle(handle.db, edited.id, inputOf(edited, "Редакция на Слави"), staffId);
    const published = await bySlug("k-pop-rechnik");
    await publishArticle(handle.db, published.id, null, staffId);
    const save = async (id: string, agency: string, checked: boolean) => {
      const { id: _id, editorialCheck: _check, updatedAt: _at, ...facts } = await group(id);
      await saveGroup(handle.db, id, { ...facts, agency, checked });
    };
    await save("aespa", "SM", true);
    await save("ive", "Edited", false);
    // Returned with a note, never edited: a corrected file still replaces it and answers the note.
    const returned = await bySlug("kakvo-e-laytstik");
    await returnArticle(handle.db, returned.id, "По-кратко", staffId);
    await returnGroup(handle.db, "bts", "Провери датата");

    const corrected: Content = {
      articles: content.articles.map((a) => ({
        ...a,
        input: { ...a.input, lead: { ...a.input.lead, bg: `${a.input.lead.bg} Поправено.` } },
      })),
      groups: content.groups.map((g) => ({ ...g, agency: "Corrected" })),
      tours: [],
    };
    const result = await importContent(handle.db, corrected, new Date(Date.now() + 1000));
    expect(result).toEqual({
      articles: { created: 0, updated: 13, kept: 2 },
      groups: { created: 0, updated: 97, kept: 2 },
      tours: { created: 0, updated: 0, kept: 0 },
    });
    expect((await bySlug("kakvo-e-fotokarta")).title.bg).toBe("Редакция на Слави");
    expect((await bySlug("k-pop-rechnik")).lead.bg).not.toContain("Поправено.");
    expect((await bySlug("kakvo-e-laytstik")).lead.bg).toContain("Поправено.");
    expect((await group("aespa")).agency).toBe("SM");
    expect((await group("ive")).agency).toBe("Edited");
    expect((await group("bts")).agency).toBe("Corrected");
    expect((await bySlug("kakvo-e-laytstik")).review).toMatchObject({
      note: "По-кратко",
      fixedAt: expect.any(String),
    });
    expect((await group("bts")).review).toMatchObject({
      note: "Провери датата",
      fixedAt: expect.any(String),
    });
  });

  it("corrects an untouched tour draft, leaves edited and published ones, and sends no e-mail", async () => {
    const tour = async (groupId: string) => {
      const [row] = await handle.db.select().from(tours).where(eq(tours.groupId, groupId));
      if (!row) throw new Error(`no tour of ${groupId}`);
      return row;
    };
    const inputFor = (groupId: string) => {
      const found = content.tours.find((x) => x.input.groupId === groupId);
      if (!found) throw new Error(`no prepared tour of ${groupId}`);
      return found.input;
    };
    const staff = { id: staffId, role: "admin" };
    await saveTour(handle.db, (await tour("ateez")).id, inputFor("ateez"), staff, "");
    await publishTour(handle.db, (await tour("aespa")).id, staff, "");
    await withdrawTour(handle.db, (await tour("enhypen")).id, "Провери Берлин");

    const corrected: Content = {
      articles: [],
      groups: content.groups,
      tours: content.tours.map((x) => ({
        ...x,
        input: { ...x.input, dates: x.input.dates.map((d) => ({ ...d, venue: "Corrected" })) },
      })),
    };
    const result = await importContent(handle.db, corrected, new Date(Date.now() + 2000));
    expect(result.tours).toEqual({ created: 0, updated: content.tours.length - 2, kept: 2 });
    const venues = async (groupId: string) => {
      const rows = await handle.db
        .select()
        .from(tourDates)
        .where(eq(tourDates.tourId, (await tour(groupId)).id));
      return { n: rows.length, corrected: rows.every((r) => r.venue === "Corrected") };
    };
    expect(await venues("enhypen")).toEqual({ n: inputFor("enhypen").dates.length, corrected: true });
    expect((await venues("ateez")).corrected).toBe(false);
    expect((await venues("aespa")).corrected).toBe(false);
    expect((await tour("enhypen")).review).toMatchObject({
      note: "Провери Берлин",
      fixedAt: expect.any(String),
    });
    expect(await handle.db.select().from(jobs)).toHaveLength(0);
  });
});
