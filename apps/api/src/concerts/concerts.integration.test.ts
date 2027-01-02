import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type {
  AdminTour,
  ConcertList,
  GroupPage,
  HomePage,
  LoginResponse,
  TourInput,
  TourPage,
} from "@kummie/contracts";
import { addDays, businessDay } from "@kummie/core";
import { like, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "../adapters/disk-storage";
import type { EmailAdapter } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createPgCatalogueRepository } from "../catalogue/pg-repository";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { consents, customerLists, customers, jobs } from "../db/schema";
import { seed } from "../db/seed";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";

describe.skipIf(!safe)("concerts and tours (D14) on PostgreSQL", () => {
  let handle: DatabaseHandle;
  let app: ReturnType<typeof buildApp>;
  const storage = new MemoryStorage("http://api.test/media");
  const email: EmailAdapter = { name: "memory", send: async () => ({ messageId: "1", accepted: true }) };
  const fake = new FakePaymentProvider("http://localhost:3001/fake-pay", "test-secret");
  const cookies = { content: "", admin: "" };

  const staff = (
    role: keyof typeof cookies,
    method: "GET" | "POST" | "PUT",
    path: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url: path,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin: ADMIN, cookie: cookies[role] },
    });
  const read = (path: string) => app.inject({ method: "GET", url: path, headers: { origin: WEB } });
  /** A member, optionally following ILLIT and with "Comebacks и концерти" on or off. */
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
  const tourJobs = () => handle.db.select().from(jobs).where(like(jobs.idempotencyKey, "tour%"));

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
      catalogue: createPgCatalogueRepository(handle.db, "http://api.test/media"),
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
    for (const role of ["content", "admin"] as const) {
      const address = `${role}@kummie.test`;
      await createStaff(handle.db, { email: address, name: role, role, password: PASSWORD });
      const login = (
        await app.inject({
          method: "POST",
          url: "/admin-api/auth/login",
          payload: { email: address, password: PASSWORD },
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
      cookies[role] = String(enrolled.headers["set-cookie"]).split(";")[0] ?? "";
    }
  });

  afterAll(async () => {
    await app?.close();
    await handle?.close();
  });

  const today = businessDay(new Date());
  const source = {
    sourceKind: "seller",
    sourceUrl: "https://seller.example/tour",
    checkedOn: today,
  } as const;
  const berlin = {
    ...source,
    date: addDays(today, 30),
    time: "20:00",
    country: "DE",
    city: { bg: "Берлин", en: "Berlin" },
    venue: "Arena",
    address: "",
    status: "on_sale",
    tickets: [{ name: "Official seller", url: "https://seller.example/berlin" }],
    sales: [{ kind: "general", date: addDays(today, 5), time: "11:00" }],
  } as const;
  const sample: TourInput = {
    ...source,
    groupId: "illit",
    name: { bg: "Примерно турне", en: "Sample tour" },
    description: null,
    prices: null,
    dates: [
      { ...berlin, tickets: [...berlin.tickets], sales: [...berlin.sales] },
      {
        ...berlin,
        country: "RO",
        city: { bg: "Букурещ", en: "Bucharest", ro: "București" },
        date: addDays(today, 40),
        status: "announced",
        tickets: [],
        sales: [...berlin.sales],
      },
      { ...berlin, date: addDays(today, -10), tickets: [...berlin.tickets], sales: [] },
    ],
  };
  let tour: AdminTour;
  const toInput = (saved: AdminTour): TourInput => ({
    groupId: saved.groupId,
    name: saved.name,
    description: saved.description,
    prices: saved.prices,
    sourceKind: saved.sourceKind,
    sourceUrl: saved.sourceUrl,
    checkedOn: saved.checkedOn,
    dates: saved.dates,
  });
  const dates = async (path = "/concerts") => ((await read(path)).json() as ConcertList).items;

  it("keeps a tour off the site until an admin publishes it, and never without a source", async () => {
    await member("fan@kummie.test", true, true);
    await member("quiet@kummie.test", true, false);
    const created = await staff("content", "POST", "/admin-api/tours", { ...sample, checkedOn: null });
    expect(created.statusCode).toBe(200);
    tour = created.json() as AdminTour;
    expect(tour).toMatchObject({ slug: "illit-sample-tour", status: "draft", followers: 1 });
    expect(tour.problems).toEqual([{ code: "not_checked" }]);
    const path = `/admin-api/tours/${tour.id}`;
    expect((await staff("admin", "POST", `${path}/publish`, {})).statusCode).toBe(409);

    tour = (await staff("content", "PUT", path, { ...toInput(tour), checkedOn: today })).json() as AdminTour;
    expect(tour.dates.map((d) => d.id)).toHaveLength(3);
    expect(((await staff("content", "POST", `${path}/submit`, {})).json() as AdminTour).status).toBe(
      "review",
    );
    expect((await staff("content", "POST", `${path}/publish`, {})).statusCode).toBe(403);
    expect(await dates()).toEqual([]);
    expect((await read("/concerts/illit-sample-tour")).statusCode).toBe(404);

    const returned = (
      await staff("admin", "POST", `${path}/return`, { note: "Провери часа" })
    ).json() as AdminTour;
    expect(returned).toMatchObject({ status: "draft", review: { note: "Провери часа", fixedAt: null } });
    const again = (await staff("content", "POST", `${path}/submit`, {})).json() as AdminTour;
    expect(again.review?.fixedAt).toBeTruthy();

    tour = (await staff("admin", "POST", `${path}/publish`, {})).json() as AdminTour;
    expect(tour).toMatchObject({ status: "published", review: null });
    const mails = await tourJobs();
    expect(mails).toHaveLength(1);
    expect(JSON.stringify(mails[0]?.payload)).toContain("Берлин, Arena · В продажба");
  });

  it("shows the dates on the list, the tour, the group and the home page", async () => {
    const list = await dates();
    expect(list.map((d) => d.country)).toEqual(["DE", "RO"]);
    expect(list[0]).toMatchObject({ groupName: "ILLIT", time: "20:00", homeTime: "21:00", checkedOn: today });
    expect(list[1]?.nextSale).toMatchObject({ kind: "general", date: addDays(today, 5) });
    expect(await dates("/concerts?past=1")).toHaveLength(1);
    const page = (await read("/concerts/illit-sample-tour")).json() as TourPage;
    expect(page.dates).toHaveLength(3);
    expect(page.sales).toHaveLength(1);
    expect(page.groupPage).toBe(false);
    const home = (await read("/home?locale=bg")).json() as HomePage;
    expect(home.concerts).toHaveLength(2);
    expect(home.heroCards.some((c) => c.kind === "concert" && c.concert.country === "DE")).toBe(true);
    await handle.db.execute(sql`update groups set editorial_check = false where id = 'illit'`);
    expect(((await read("/groups/illit?locale=en")).json() as GroupPage).concerts).toHaveLength(2);

    const ics = await read(`/concerts/dates/${list[0]?.id}/calendar.ics?locale=bg`);
    expect(ics.headers["content-type"]).toContain("text/calendar");
    expect(ics.body).toContain("BEGIN:VEVENT");
  });

  it("lets only an admin change a published tour and sends one e-mail per change", async () => {
    const path = `/admin-api/tours/${tour.id}`;
    const moved = { ...toInput(tour), dates: tour.dates.map((d) => ({ ...d })) };
    const first = moved.dates.find((d) => d.country === "DE" && d.date > today);
    if (!first) throw new Error("no date");
    first.status = "postponed";
    expect((await staff("content", "PUT", path, moved)).statusCode).toBe(403);
    expect((await staff("admin", "PUT", path, { ...moved, sourceUrl: "" })).statusCode).toBe(409);
    expect(((await staff("admin", "PUT", path, moved)).json() as AdminTour).corrections).toBe(1);
    // The same content again changes nothing for followers.
    expect(((await staff("admin", "PUT", path, moved)).json() as AdminTour).corrections).toBe(1);
    const mails = await tourJobs();
    expect(mails).toHaveLength(2);
    const fix = JSON.stringify(mails.find((m) => m.idempotencyKey?.startsWith("tour-fix"))?.payload);
    expect(fix).toContain("Отложено");
    expect(fix).not.toContain("Букурещ");
    const home = (await read("/home?locale=bg")).json() as HomePage;
    expect(home.concerts.map((c) => c.country)).toEqual(["RO"]);

    await staff("admin", "POST", `${path}/unpublish`, {});
    expect(await dates()).toEqual([]);
    await staff("admin", "POST", `${path}/publish`, {});
    expect(await tourJobs()).toHaveLength(2);

    // Returned, changed and published again: one more e-mail, only with the date that moved.
    const back = (await staff("admin", "POST", `${path}/return`, { note: "Нов час" })).json() as AdminTour;
    const edited = toInput(back);
    const bucharest = edited.dates.find((d) => d.country === "RO");
    if (!bucharest) throw new Error("no date");
    bucharest.time = "18:30";
    await staff("content", "PUT", path, edited);
    expect(await tourJobs()).toHaveLength(2);
    const live = (await staff("admin", "POST", `${path}/publish`, {})).json() as AdminTour;
    expect(live.corrections).toBe(2);
    const all = await tourJobs();
    expect(all).toHaveLength(3);
    const last = JSON.stringify(all.find((m) => m.idempotencyKey?.includes(":2:"))?.payload);
    expect(last).toContain("18:30");
    expect(last).not.toContain("Берлин");
  });
});
