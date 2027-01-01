import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { AdminReferrerList, KummiesAccount, LoginResponse, ReferralInfo } from "@kummie/contracts";
import { and, eq, lt, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { referralReward } from "@kummie/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailAdapter, EmailMessage } from "../adapters/email";
import { FakePaymentProvider } from "../adapters/fake-payment";
import { accountJobHandlers } from "../accounts/erasure";
import { createStaff } from "../admin/staff-cli";
import { buildApp } from "../app";
import { createSecretBox } from "../auth/crypto";
import { timeStep, totpCode } from "../auth/totp";
import { createDatabase, type DatabaseHandle } from "../db/client";
import { customers, products, referrals, variants } from "../db/schema";
import { seed } from "../db/seed";
import { processDueJobs } from "../jobs/outbox";

/** Same safety rule as the other database tests: only databases named *_test, which are wiped. */
const url = process.env.TEST_DATABASE_URL;
const safe = !!url && /\/[^/?]+_test(\?|$)/.test(url);

const WEB = "http://localhost:3000";
const ADMIN = "http://localhost:5180";
const PASSWORD = "a long test-only password";
const ADDRESS = {
  name: "Приятел",
  line1: "ул. Шипка 1",
  line2: null,
  city: "София",
  postcode: "1000",
  country: "BG",
  phone: "+359 888 123 456",
};

describe.skipIf(!safe)("Доведи приятел (D-078) on PostgreSQL", () => {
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
  let priceCents = 0;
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
      remoteAddress: `10.10.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(payload === undefined ? {} : { payload: payload as object }),
      headers: { origin, ...headers },
    });
  }
  async function deliver() {
    outbox.length = 0;
    await processDueJobs(handle.db, accountJobHandlers(email), { log: { info: () => {}, error: () => {} } });
    return [...outbox];
  }
  /** Signs up (optionally with a code), confirms the e-mail and returns the session cookie. */
  async function signUp(address: string, referralCode?: string) {
    await call("POST", "/auth/signup", {
      email: address,
      password: PASSWORD,
      name: address.split("@")[0],
      birthDate: "1999-05-05",
      locale: "bg",
      acceptTerms: true,
      ...(referralCode ? { referralCode } : {}),
    });
    const verify = (await deliver()).find((m) => m.to === address);
    const token = /#t=([A-Za-z0-9_-]+)/.exec(verify?.text ?? "")?.[1] ?? "";
    const verified = await call("POST", "/auth/verify", { token });
    return `kummie_session=${verified.cookies.find((x) => x.name === "kummie_session")?.value}`;
  }
  async function paidOrder(cookie: string, qty = 1) {
    await call("PUT", "/cart/lines", { variantId, qty }, { cookie });
    const checkout = (
      await call(
        "POST",
        "/checkout",
        { locale: "bg", address: ADDRESS, invoice: null, acceptTerms: true },
        { cookie },
      )
    ).json();
    const sessionId = decodeURIComponent(String(checkout.redirectUrl).split("/fake-pay/")[1] ?? "");
    await app.inject({
      method: "POST",
      url: `/fake-pay/${encodeURIComponent(sessionId)}/pay`,
      payload: "x=1",
      headers: { "content-type": "text/plain" },
    });
    return checkout.orderId as string;
  }
  const balance = async (cookie: string) =>
    ((await call("GET", "/account/kummies", undefined, { cookie })).json() as KummiesAccount).balance;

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
    // A version under €30, so one unit is a small first order.
    const [row] = await handle.db
      .select({ id: variants.id, priceCents: variants.priceCents })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(products.status, "published"), lt(variants.priceCents, 3000)))
      .limit(1);
    variantId = row?.id ?? "";
    priceCents = row?.priceCents ?? 0;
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

  it("gives the referrer 10 Kummies on the friend's first paid order, takes them back on its refund", async () => {
    const mara = await signUp("mara@kummie.test");
    const info = (await call("GET", "/account/referral", undefined, { cookie: mara })).json() as ReferralInfo;
    expect(info).toMatchObject({
      eligible: true,
      active: true,
      invited: 0,
      reward: { orderFromCents: 3000, firstKummies: 60, stepKummies: 30, stepCents: 3000 },
    });
    expect(info.link).toBe(`${WEB}/bg/signup?ref=${info.code}`);
    expect(info.qrSvg).toMatch(/^<svg/);

    // The friend types the code in lower case with a dash: still recognised.
    const code = info.code ?? "";
    const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()}`;
    const friend = await signUp("niki@kummie.test", typed);
    expect((await handle.db.select().from(referrals)).length).toBe(1);

    // A first order under €30 brings nothing; the referral waits for an order of €30+.
    await paidOrder(friend, 1);
    expect(await balance(mara)).toBe(0);

    // €60+ of goods: 60 + 30 = 90 Kummies or more, by the €30 steps (D-079).
    const qty = Math.ceil(6000 / priceCents);
    const reward = referralReward(qty * priceCents);
    expect(reward).toBeGreaterThanOrEqual(90);
    const first = await paidOrder(friend, qty);
    expect(await balance(mara)).toBe(reward);
    const history = (
      (await call("GET", "/account/kummies", undefined, { cookie: mara })).json() as KummiesAccount
    ).history;
    expect(history[0]).toMatchObject({ kind: "referral", amount: reward });

    // A second order brings nothing more.
    await paidOrder(friend, qty);
    expect(await balance(mara)).toBe(reward);
    expect(
      ((await call("GET", "/account/referral", undefined, { cookie: mara })).json() as ReferralInfo).rewarded,
    ).toBe(1);

    // The rewarded order is refunded in full: the reward goes back.
    await call("POST", `/orders/${first}/cancel`, {}, { cookie: friend });
    expect(await balance(mara)).toBe(0);
  });

  it("ignores own and stopped codes, and shows staff who invites whom", async () => {
    const [mara] = await handle.db.select().from(customers).where(eq(customers.email, "mara@kummie.test"));
    let list = (
      await call("GET", "/admin-api/referrals", undefined, { cookie: staffCookie }, ADMIN)
    ).json() as AdminReferrerList;
    expect(list.items).toEqual([
      expect.objectContaining({ email: "mara@kummie.test", invited: 1, active: true }),
    ]);
    expect((await call("GET", "/admin-api/referrals", undefined, {}, ADMIN)).statusCode).toBe(401);

    list = (
      await call("PUT", `/admin-api/referrals/${mara?.id}`, { active: false }, { cookie: staffCookie }, ADMIN)
    ).json() as AdminReferrerList;
    expect(list.items[0]?.active).toBe(false);
    const code = list.items[0]?.code ?? "";
    await signUp("late@kummie.test", code);
    await signUp("bogus@kummie.test", "NOTACODE");
    expect((await handle.db.select().from(referrals)).length).toBe(1);
  });
});
