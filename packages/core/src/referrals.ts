/**
 * "Доведи приятел" (M3 part 3, D-058, D-075, D-078): every customer aged 13+ has a personal code;
 * a friend who signs up with it brings the referrer 10 Kummies on the friend's first paid order.
 * Pure functions.
 */
import { ageOn } from "./age";

export const REFERRAL_KUMMIES = 10;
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
