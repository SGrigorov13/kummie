/**
 * "Доведи приятел" (M3 part 3, D-058, D-075, D-078): every customer aged 13+ has a personal code;
 * a friend who signs up with it brings the referrer Kummies on the friend's first paid order of
 * €30 or more — 60, plus 30 for every further €30 (D-079). Pure functions.
 */
import { ageOn } from "./age";

/** The friend's first order must reach this (goods after the Kummies discount, without delivery). */
export const REFERRAL_ORDER_FROM_CENTS = 3000;
/** Kummies for the first €30, and for every further €30 (D-079). */
export const REFERRAL_FIRST_KUMMIES = 60;
export const REFERRAL_STEP_KUMMIES = 30;
export const REFERRAL_STEP_CENTS = 3000;

/**
 * The referrer's Kummies for the friend's first order (D-079): from €30.00 → 60, from €60.00 → 90,
 * from €90.00 → 120 … no cap. Below €30 nothing (the next order of €30+ counts).
 */
export function referralReward(baseCents: number): number {
  if (!Number.isInteger(baseCents) || baseCents < REFERRAL_ORDER_FROM_CENTS) return 0;
  const steps = Math.floor(baseCents / REFERRAL_STEP_CENTS);
  return REFERRAL_FIRST_KUMMIES + (steps - 1) * REFERRAL_STEP_KUMMIES;
}
/** Who may invite (D-075): 13 or older. */
export const REFERRAL_MIN_AGE = 13;
/** Letters and digits that cannot be confused (no 0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_CODE = /^[A-HJ-NP-Z2-9]{8}$/;

/** A code from random bytes (the API passes crypto-random bytes). */
export function referralCode(random: Uint8Array): string {
  if (random.length < REFERRAL_CODE_LENGTH) throw new Error("Not enough random bytes");
  let code = "";
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) code += ALPHABET[(random[i] ?? 0) % ALPHABET.length];
  return code;
}

/** Reads a code typed or scanned by a person: upper case, without spaces or dashes. */
export function normaliseReferralCode(input: string): string | null {
  const code = input.trim().toUpperCase().replace(/[\s-]/g, "");
  return REFERRAL_CODE.test(code) ? code : null;
}

export function canInvite(birthDate: string | null, today: string): boolean {
  if (!birthDate) return false;
  const age = ageOn(birthDate, today);
  return age !== null && age >= REFERRAL_MIN_AGE;
}
