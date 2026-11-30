import { randomBytes } from "node:crypto";
import type { AdminReferrerList, ReferralInfo } from "@kummie/contracts";
import {
  businessDay,
  canInvite,
  kummiesValidUntil,
  normaliseReferralCode,
  REFERRAL_FIRST_KUMMIES,
  REFERRAL_ORDER_FROM_CENTS,
  REFERRAL_STEP_CENTS,
  REFERRAL_STEP_KUMMIES,
  referralReward,
  referralCode,
} from "@kummie/core";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import QRCode from "qrcode";
import type { Database } from "../db/client";
import { customers, kummiesLedger, referralCodes, referrals } from "../db/schema";
import type { OrderRow, Tx } from "../shop/basics";

type Customer = typeof customers.$inferSelect;

const REWARD = {
  orderFromCents: REFERRAL_ORDER_FROM_CENTS,
  firstKummies: REFERRAL_FIRST_KUMMIES,
  stepKummies: REFERRAL_STEP_KUMMIES,
  stepCents: REFERRAL_STEP_CENTS,
};

/** The customer's code, made on first use (only for customers aged 13+, D-075). */
async function ensureCode(db: Database, customer: Customer) {
  const [existing] = await db.select().from(referralCodes).where(eq(referralCodes.customerId, customer.id));
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt++) {
    const [created] = await db
      .insert(referralCodes)
      .values({ customerId: customer.id, code: referralCode(randomBytes(8)) })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    const [mine] = await db.select().from(referralCodes).where(eq(referralCodes.customerId, customer.id));
    if (mine) return mine; // made meanwhile by another request
  }
  throw new Error("could not make a referral code");
}

/** Профил → Доведи приятел: the code, the link, its QR code and how many friends came. */
export async function referralInfo(db: Database, customer: Customer, webUrl: string): Promise<ReferralInfo> {
  const none = {
    eligible: false,
    code: null,
    link: null,
    qrSvg: null,
    active: false,
    invited: 0,
    rewarded: 0,
    reward: REWARD,
  };
  if (!canInvite(customer.birthDate, businessDay(new Date()))) return none;
  const row = await ensureCode(db, customer);
  const link = `${webUrl.replace(/\/$/, "")}/${customer.locale}/signup?ref=${row.code}`;
  const [counts] = await db
    .select({
      invited: sql<number>`count(*)::int`,
      rewarded: sql<number>`count(${referrals.rewardedAt})::int`,
    })
    .from(referrals)
    .where(eq(referrals.referrerId, customer.id));
  return {
    eligible: true,
    code: row.code,
    link,
    qrSvg: await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }),
    active: row.active,
    invited: counts?.invited ?? 0,
    rewarded: counts?.rewarded ?? 0,
    reward: REWARD,
  };
}

/**
 * At sign-up: remembers who invited the new customer, when the code is valid and active and is
 * not their own. The first referrer stays (a later sign-up attempt does not change it).
 */
export async function recordReferral(tx: Tx, friend: Customer, input: string | undefined) {
  const code = input ? normaliseReferralCode(input) : null;
  if (!code) return;
  const [owner] = await tx
    .select({
      customerId: referralCodes.customerId,
      active: referralCodes.active,
      deletedAt: customers.deletedAt,
    })
    .from(referralCodes)
    .innerJoin(customers, eq(customers.id, referralCodes.customerId))
    .where(eq(referralCodes.code, code));
  if (!owner || !owner.active || owner.deletedAt || owner.customerId === friend.id) return;
  await tx
    .insert(referrals)
    .values({ referrerId: owner.customerId, friendId: friend.id, code })
    .onConflictDoNothing();
}

/**
 * On a paid order: the friend's first paid order of €30 or more brings the referrer 60 Kummies, plus
 * 30 for every further €30 (D-079). A smaller order leaves the referral waiting for the next one.
 */
export async function rewardReferral(tx: Tx, order: OrderRow) {
  if (!order.customerId) return;
  const amount = referralReward(order.goodsCents - order.kummiesDiscountCents);
  if (amount === 0) return;
  const [referral] = await tx
    .select({ r: referrals, active: referralCodes.active })
    .from(referrals)
    .innerJoin(referralCodes, eq(referralCodes.customerId, referrals.referrerId))
    .where(and(eq(referrals.friendId, order.customerId), isNull(referrals.rewardedAt)))
    .for("update");
  if (!referral || !referral.active) return;
  const earnedOn = businessDay(new Date());
  await tx
    .insert(kummiesLedger)
    .values({
      customerId: referral.r.referrerId,
      orderId: order.id,
      kind: "referral",
      amount,
      earnedOn,
      validUntil: kummiesValidUntil(earnedOn),
      ref: "reward",
    })
    .onConflictDoNothing();
  await tx
    .update(referrals)
    .set({ rewardOrderId: order.id, rewardedAt: new Date() })
    .where(eq(referrals.id, referral.r.id));
}

/** The rewarded order was refunded in full: the reward goes back and the next paid order counts. */
export async function revokeReferralReward(tx: Tx, orderId: string) {
  const [referral] = await tx.select().from(referrals).where(eq(referrals.rewardOrderId, orderId));
  if (!referral) return;
  const [given] = await tx
    .select({ amount: kummiesLedger.amount })
    .from(kummiesLedger)
    .where(
      and(
        eq(kummiesLedger.orderId, orderId),
        eq(kummiesLedger.kind, "referral"),
        eq(kummiesLedger.ref, "reward"),
      ),
    );
  await tx
    .insert(kummiesLedger)
    .values({
      customerId: referral.referrerId,
      orderId,
      kind: "referral",
      amount: -(given?.amount ?? 0),
      ref: "revoke",
    })
    .onConflictDoNothing();
  await tx
    .update(referrals)
    .set({ rewardOrderId: null, rewardedAt: null })
    .where(eq(referrals.id, referral.id));
}

/** Admin → Покани: referrers with their numbers, most rewarded first (to spot abuse). */
export async function listReferrers(db: Database): Promise<AdminReferrerList> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await db
    .select({
      customerId: referralCodes.customerId,
      code: referralCodes.code,
      active: referralCodes.active,
      name: customers.name,
      email: customers.email,
      invited: sql<number>`count(${referrals.id})::int`,
      rewarded: sql<number>`count(${referrals.rewardedAt})::int`,
      rewardedLast30: sql<number>`count(${referrals.rewardedAt}) filter (where ${referrals.rewardedAt} >= ${since})::int`,
    })
    .from(referralCodes)
    .innerJoin(customers, eq(customers.id, referralCodes.customerId))
    .innerJoin(referrals, eq(referrals.referrerId, referralCodes.customerId))
    .groupBy(
      referralCodes.customerId,
      referralCodes.code,
      referralCodes.active,
      customers.name,
      customers.email,
    )
    .orderBy(desc(sql`count(${referrals.rewardedAt})`))
    .limit(200);
  return { items: rows };
}

/** Staff stop (or restart) a code; a stopped code brings no new friends and no rewards. */
export async function setReferralActive(db: Database, customerId: string, active: boolean) {
  const updated = await db
    .update(referralCodes)
    .set({ active })
    .where(eq(referralCodes.customerId, customerId))
    .returning({ customerId: referralCodes.customerId });
  return updated.length > 0;
}
