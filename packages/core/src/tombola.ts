/**
 * KUMMIE quarterly tombola (M3 part 4, D-080): free to enter, no purchase. A member enters and
 * accepts that tombola's rules (versioned). Under 18 the entry counts only with a parent's
 * confirmation from an e-mail link; a minor's prize goes to the parent, who confirms again.
 * The draw is random and recorded. Pure functions.
 */
import { ADULT_AGE, ageOn } from "./age";

/** The parent's link works this long for the first confirmation (withdrawing works any time). */
export const PARENT_LINK_DAYS = 14;
/** At least this long between two e-mails to a parent for the same entry. */
export const PARENT_RESEND_MINUTES = 10;
/** At most this many parent e-mails per entry (against misuse of the form). */
export const PARENT_MAX_REQUESTS = 5;

export type TombolaPhase = "upcoming" | "open" | "closed" | "drawn";

export function tombolaPhase(
  t: { opensAt: Date; closesAt: Date; drawnAt: Date | null },
  now: Date,
): TombolaPhase {
  if (t.drawnAt) return "drawn";
  if (now.getTime() < t.opensAt.getTime()) return "upcoming";
  if (now.getTime() < t.closesAt.getTime()) return "open";
  return "closed";
}

/** Under 18 on that day (accounts without a birth date are treated as adults, like elsewhere). */
export function needsParent(birthDate: string | null, day: string): boolean {
  if (!birthDate) return false;
  const age = ageOn(birthDate, day);
  return age !== null && age < ADULT_AGE;
}

/** Does the entry count in the draw: an adult on the draw day, or a minor with a parent's yes. */
export function entryCounts(input: {
  birthDate: string | null;
  drawDay: string;
  parentConfirmed: boolean;
}): boolean {
  return !needsParent(input.birthDate, input.drawDay) || input.parentConfirmed;
}

/**
 * How a winner is published: first name and the initial of the last name ("Дари П."). Minors are
 * never named — only their entry number is published.
 */
export function publicWinnerName(name: string, minor: boolean): string | null {
  if (minor) return null;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const first = parts[0] ?? "";
  if (parts.length === 1) return first;
  const last = parts[parts.length - 1] ?? "";
  return `${first} ${last.charAt(0).toLocaleUpperCase()}.`;
}

/**
 * The draw order: entries sorted by a score the API derives from a random seed recorded with the
 * draw (sha256 of "seed:number"), so anyone with the seed and the entry numbers gets the same
 * order. Winners are the first places; the next ones are the reserves.
 */
export function drawOrder(entries: readonly { number: number; score: string }[]): number[] {
  return entries
    .toSorted((a, b) => (a.score < b.score ? -1 : a.score > b.score ? 1 : a.number - b.number))
    .map((e) => e.number);
}

/** "parent@example.com" → "p*****@example.com", to show which address the link went to. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  return `${local.charAt(0)}${"*".repeat(Math.max(3, local.length - 1))}${email.slice(at)}`;
}
