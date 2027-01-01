import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { AdminComeback, AdminGroup, ComebackList, GroupPage, LoginResponse } from "@kummie/contracts";
import { addDays, businessDay, nextSendTime } from "@kummie/core";
import { eq, like, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "../adapters/disk-storage";
import type { EmailAdapter } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { consents, customerLists, customers, groups, jobs } from "../db/schema";
import { seed } from "../db/seed";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";

describe.skipIf(!safe)("group pages and the comeback calendar (M4 part 2) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const storage = new MemoryStorage("http://api.test/media");
  const email: EmailAdapter = { name: "memory", send: async () => ({ messageId: "1", accepted: true }) };
  const fake = new FakePaymentProvider("http://localhost:3001/fake-pay", "test-secret");
  let staffCookie = "";

  const staff = (method: "GET" | "POST" | "PUT", path: string, payload?: unknown) =>
    app.inject({
      method,
      url: path,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: ADMIN, cookie: staffCookie },
    });
  const read = (path: string) => app.inject({ method: "GET", url: path, headers: { origin: WEB } });
  /** A member, optionally following ILLIT and with "Comebacks" on or off. */
  async function member(address: string, follows: boolean, comebacksOn: boolean | null) {
    const [c] = await handle.db
      .insert(customers)
      .values({
        email: address,
        passwordHash: "x",
        name: address.split("@")[0] ?? "",
        birthDate: "2000-01-01",
        emailVerifiedAt: new Date(),
      })
      .returning();
    if (!c) throw new Error("no customer");
    if (follows)
      await handle.db.insert(customerLists).values({ customerId: c.id, kind: "follow", itemId: "illit" });
    if (comebacksOn !== null)
      await handle.db
        .insert(consents)
        .values({ customerId: c.id, kind: "notify_comebacks", granted: comebacksOn, source: "account" });
    return c.id;
  }
  const comebackJobs = () => handle.db.select().from(jobs).where(like(jobs.idempotencyKey, "comeback%"));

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
      media: storage,
      admin: {
        db: handle.db,
        secretBox: createSecretBox(randomBytes(32).toString("base64")),
        allowedOrigins: [ADMIN],
        cookieSecure: false,
        storage,
        shop,
      },
    });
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

  it("opens a group page after the editorial check, with facts as text and https links only", async () => {
    expect((await read("/groups/illit?locale=bg")).statusCode).toBe(404);
    const facts = {
      name: "ILLIT",
      aka: null,
      generation: 5,
      agency: "BELIFT LAB",
      debutDate: "2024-03-25",
      fandom: "GLLIT",
      colors: "",
      lightstick: "",
      members: ["Yunah", "Minju", "Moka", "Wonhee", "Iroha"],
      description: { bg: "Група от пето поколение.", en: "A fifth-generation group." },
      links: [{ label: "Official site", url: "https://example.com/illit" }],
      checked: true,
    };
    expect(
      (
        await staff("PUT", "/admin-api/groups/illit", {
          ...facts,
          links: [{ label: "x", url: "http://x.example" }],
        })
      ).statusCode,
    ).toBe(400);
    const saved = (await staff("PUT", "/admin-api/groups/illit", facts)).json() as AdminGroup;
    expect(saved.editorialCheck).toBe(false);
    const page = (await read("/groups/illit?locale=en")).json() as GroupPage;
    expect(page).toMatchObject({
      name: "ILLIT",
      agency: "BELIFT LAB",
      description: "A fifth-generation group.",
    });
    expect(page.members).toHaveLength(5);

    // Re-running the seed keeps what the editor checked and changed.
    await handle.db.update(groups).set({ name: "ILLIT (edited)" }).where(eq(groups.id, "illit"));
    await seed(handle.db);
    const [after] = await handle.db.select().from(groups).where(eq(groups.id, "illit"));
    expect(after?.name).toBe("ILLIT (edited)");
  });

  it("sends a group back with a note, hides its page and clears the note once it is checked", async () => {
    const path = "/admin-api/groups/illit";
    expect((await staff("POST", `${path}/return`, { note: " " })).statusCode).toBe(400);
    const returned = (
      await staff("POST", `${path}/return`, { note: "Провери цветовете" })
    ).json() as AdminGroup;
    expect(returned).toMatchObject({
      editorialCheck: true,
      review: { note: "Провери цветовете", fixedAt: null },
    });
    expect((await read("/groups/illit?locale=bg")).statusCode).toBe(404);
    const fixed = (await staff("POST", `${path}/fixed`, {})).json() as AdminGroup;
    expect(fixed.review?.fixedAt).toEqual(expect.any(String));
    const { id: _id, editorialCheck: _check, followers: _f, review: _r, ...facts } = fixed;
    const checked = (await staff("PUT", path, { ...facts, checked: true })).json() as AdminGroup;
    expect(checked).toMatchObject({ editorialCheck: false, review: null });
    expect((await read("/groups/illit?locale=bg")).statusCode).toBe(200);
  });

  it("publishes comebacks with a source and e-mails followers once, with one correction for a new date", async () => {
    const ani = await member("ani@kummie.test", true, true);
    await member("bobi@kummie.test", true, false); // follows, but "Comebacks" off
    await member("chris@kummie.test", false, true); // "Comebacks" on, but does not follow
    const date = addDays(businessDay(new Date()), 10);

    // Incomplete: no English title, an http source → not publishable.
    let entry = (
      await staff("POST", "/admin-api/comebacks", {
        groupId: "illit",
        kind: "album",
        title: { bg: "Мини албум", en: "" },
        date,
        time: "11:00",
        sourceName: "официалният акаунт на агенцията",
        sourceUrl: "http://example.com/notice",
      })
    ).json() as AdminComeback;
    expect(entry.problems.map((p) => p.code)).toEqual(["missing_title", "bad_source_url"]);
    expect(entry.followers).toBe(1);
    expect((await staff("POST", `/admin-api/comebacks/${entry.id}/publish`, {})).statusCode).toBe(409);
    const complete = {
      groupId: "illit",
      kind: "album" as const,
      title: { bg: "Мини албум", en: "Mini album" },
      date,
      time: "11:00",
      sourceName: "официалният акаунт на агенцията",
      sourceUrl: "https://example.com/notice",
    };
    entry = (await staff("PUT", `/admin-api/comebacks/${entry.id}`, complete)).json() as AdminComeback;
    expect(entry.problems).toEqual([]);
    expect((await read("/comebacks?locale=en")).json().items).toEqual([]);

    // Published: on the calendar and the group page; one e-mail, to Ани only, never in quiet hours.
    const before = new Date();
    await staff("POST", `/admin-api/comebacks/${entry.id}/publish`, {});
    let queued = await comebackJobs();
    expect(queued.map((j) => j.idempotencyKey)).toEqual([`comeback:${entry.id}:${ani}`]);
    expect(Math.abs((queued[0]?.runAt.getTime() ?? 0) - nextSendTime(before).getTime())).toBeLessThan(60_000);
    const list = (await read("/comebacks?locale=en")).json() as ComebackList;
    expect(list.items[0]).toMatchObject({ title: "Mini album", date, time: "11:00", groupPage: true });
    expect(((await read("/groups/illit?locale=bg")).json() as GroupPage).comebacks).toHaveLength(1);

    // Hidden and published again: no second announcement.
    await staff("POST", `/admin-api/comebacks/${entry.id}/unpublish`, {});
    await staff("POST", `/admin-api/comebacks/${entry.id}/publish`, {});
    expect(await comebackJobs()).toHaveLength(1);

    // A new date: one short correction; saving without a change of date sends nothing.
    entry = (
      await staff("PUT", `/admin-api/comebacks/${entry.id}`, { ...complete, date: addDays(date, 2) })
    ).json() as AdminComeback;
    expect(entry.corrections).toBe(1);
    await staff("PUT", `/admin-api/comebacks/${entry.id}`, {
      ...complete,
      date: addDays(date, 2),
      sourceName: "агенцията",
    });
    queued = await comebackJobs();
    expect(queued.map((j) => j.idempotencyKey).toSorted()).toEqual(
      [`comeback-fix:${entry.id}:1:${ani}`, `comeback:${entry.id}:${ani}`].toSorted(),
    );
    const fix = queued.find((j) => j.idempotencyKey.startsWith("comeback-fix"));
    expect(String(fix?.payload.subject)).toContain("ILLIT");

    // A published entry cannot lose its source.
    expect(
      (await staff("PUT", `/admin-api/comebacks/${entry.id}`, { ...complete, sourceUrl: "" })).statusCode,
    ).toBe(409);
  });
});
