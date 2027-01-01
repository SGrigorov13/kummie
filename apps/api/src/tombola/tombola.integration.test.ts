import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { AdminTombolaList, LoginResponse, ParentView, TombolaPage } from "@kummie/contracts";
import { eq, sql } from "drizzle-orm";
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
import { tombolaEntries, tombolaParentConsents, tombolas } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const HOUR = 3_600_000;

describe.skipIf(!safe)("KUMMIE quarterly tombola (D-080, D-084) on PostgreSQL", () => {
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
      remoteAddress: `10.13.${Math.floor(++ip / 250)}.${ip % 250}`,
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
  async function member(address: string, name: string, birthDate: string) {
    await call("POST", "/auth/signup", {
      email: address,
      password: PASSWORD,
      name,
      birthDate,
      locale: "bg",
      acceptTerms: true,
    });
    const verify = (await deliver()).find((m) => m.to === address);
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    return `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
  }
  const page = async (cookie?: string) =>
    (await call("GET", "/tombola?locale=bg", undefined, cookie ? { cookie } : {})).json() as TombolaPage;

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

  it("free entry with the rules, a parent's yes for minors, a recorded draw and published winners", async () => {
    const ani = await member("ani@kummie.test", "Ани Петрова", "1998-05-05");
    const boris = await member("boris@kummie.test", "Борис Иванов", "1990-01-01");
    const mimi = await member("mimi@kummie.test", "Мими", "2011-02-02");
    const zara = await member("zara@kummie.test", "Зара", "2012-03-03");

    // Staff announce the tombola: two prizes, open now.
    const now = Date.now();
    const input = {
      name: "Пролетна томбола 2027",
      prizes: [
        { bg: "Албум на винил", en: "Vinyl album" },
        { bg: "Комплект стикери KUMMIE", en: "KUMMIE sticker set" },
      ],
      opensAt: new Date(now - HOUR).toISOString(),
      closesAt: new Date(now + HOUR).toISOString(),
      drawAt: new Date(now + 2 * HOUR).toISOString(),
      rules: { bg: "Правила на томболата …", en: "Tombola rules …" },
    };
    const created = (await staff("POST", "/admin-api/tombolas", input)).json() as AdminTombolaList;
    const id = created.items[0]?.id ?? "";
    const version = created.items[0]?.rulesVersion ?? "";

    // Guests see it but cannot enter; the rules must be the ones on the page.
    expect((await page()).current).toMatchObject({ phase: "open", entries: 0, me: null });
    expect(
      (await call("POST", `/tombola/${id}/enter`, { rulesVersion: version, acceptRules: true })).statusCode,
    ).toBe(401);
    const stale = await call(
      "POST",
      `/tombola/${id}/enter`,
      { rulesVersion: "old", acceptRules: true },
      { cookie: ani },
    );
    expect(stale.json().error).toBe("tombola_rules_changed");

    for (const cookie of [ani, boris, mimi, zara])
      await call(
        "POST",
        `/tombola/${id}/enter?locale=bg`,
        { rulesVersion: version, acceptRules: true },
        { cookie },
      );
    expect((await page(ani)).current?.me?.entry).toMatchObject({ parent: "none", counts: true });
    expect((await page(mimi)).current?.me).toMatchObject({
      minor: true,
      entry: { parent: "none", counts: false },
    });

    // Once members have entered, the tombola cannot change.
    expect((await staff("PUT", `/admin-api/tombolas/${id}`, input)).statusCode).toBe(409);

    // Mimi gives her parent's e-mail (not her own); a second e-mail right away is refused.
    expect(
      (await call("POST", `/tombola/${id}/parent`, { email: "MIMI@kummie.test" }, { cookie: mimi }))
        .statusCode,
    ).toBe(409);
    await deliver();
    await call("POST", `/tombola/${id}/parent`, { email: "parent@kummie.test" }, { cookie: mimi });
    expect(
      (await call("POST", `/tombola/${id}/parent`, { email: "parent@kummie.test" }, { cookie: mimi }))
        .statusCode,
    ).toBe(429);
    const toParent = (await deliver()).find((m) => m.to === "parent@kummie.test");
    expect(toParent?.subject).toContain("Мими");
    const consentToken = /#t=([A-Za-z0-9_-]+)/.exec(toParent?.text ?? "")?.[1] ?? "";
    expect((await page(mimi)).current?.me?.entry).toMatchObject({
      parent: "pending",
      parentEmail: "p*****@kummie.test",
    });

    // The parent reads the rules and confirms with a declaration and name; time, IP, version recorded.
    let view = (await call("POST", "/tombola/parent/view", { token: consentToken })).json() as ParentView;
    expect(view).toMatchObject({ child: "Мими", consent: "pending", rulesVersion: version, prize: null });
    view = (
      await call("POST", "/tombola/parent/confirm", { token: consentToken, name: "Мария", declaration: true })
    ).json() as ParentView;
    expect(view.consent).toBe("confirmed");
    const [consent] = await handle.db.select().from(tombolaParentConsents);
    expect(consent).toMatchObject({ parentName: "Мария", rulesVersion: version });
    expect(consent?.ip).toBeTruthy();
    expect((await page(mimi)).current?.me?.entry).toMatchObject({ parent: "confirmed", counts: true });

    // The draw waits for the close; then Ани, Борис and Мими count, Зара (no parent) does not.
    expect((await staff("POST", `/admin-api/tombolas/${id}/draw`, {})).json().error).toBe(
      "tombola_not_closed",
    );
    await handle.db
      .update(tombolas)
      .set({ closesAt: new Date(Date.now() - 60_000) })
      .where(eq(tombolas.id, id));
    await deliver();
    let admin = (await staff("POST", `/admin-api/tombolas/${id}/draw`, {})).json() as AdminTombolaList;
    let drawn = admin.items[0];
    expect(drawn).toMatchObject({ phase: "drawn", validEntries: 3 });
    expect(drawn?.seed).toMatch(/^[0-9a-f]{64}$/);
    expect(drawn?.winners).toHaveLength(2);
    const ranks = await handle.db.select().from(tombolaEntries).where(eq(tombolaEntries.tombolaId, id));
    expect(
      ranks
        .filter((r) => r.drawRank !== null)
        .map((r) => r.drawRank)
        .toSorted(),
    ).toEqual([1, 2, 3]);
    let mails = await deliver();
    expect(mails.filter((m) => m.subject.includes("спечели"))).toHaveLength(2);
    expect((await staff("POST", `/admin-api/tombolas/${id}/draw`, {})).statusCode).toBe(409);

    // A prize not taken passes to the next place: until Мими wins, so her parent is asked.
    if (!drawn?.winners.some((w) => w.minor)) {
      const adult = drawn?.winners.find((w) => !w.minor);
      admin = (
        await staff("POST", `/admin-api/tombolas/${id}/winners/${adult?.id}/forfeit`, {})
      ).json() as AdminTombolaList;
      drawn = admin.items[0];
      mails = await deliver();
    }
    const active = drawn?.winners.filter((w) => !w.forfeitedAt) ?? [];
    expect(active).toHaveLength(2);
    expect(active.find((w) => w.minor)).toMatchObject({
      name: "Мими",
      parentEmail: "parent@kummie.test",
      prizeConfirmedAt: null,
    });
    const prizeMail = mails.find((m) => m.to === "parent@kummie.test");
    const prizeToken = /#t=([A-Za-z0-9_-]+)/.exec(prizeMail?.text ?? "")?.[1] ?? "";
    view = (await call("POST", "/tombola/parent/prize", { token: prizeToken })).json() as ParentView;
    expect(view.prize).toMatchObject({ confirmed: true });

    // Published: by entry number; adults also by first name and initial; minors never by name.
    const results = (await page()).results[0];
    expect(results?.validEntries).toBe(3);
    expect(results?.winners).toHaveLength(2);
    for (const w of results?.winners ?? []) expect(w.name === null || /^\S+ \S\.$/.test(w.name)).toBe(true);
    expect(results?.winners.filter((w) => w.name === null)).toHaveLength(1);
  });
});
