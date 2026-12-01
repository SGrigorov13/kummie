/**
 * Comeback calendar (M4 part 2, D-087): entries entered by staff with a source, never invented;
 * one e-mail per published comeback to the group's followers with "Comebacks" on, never in quiet
 * hours (22:00–08:00 Sofia time: such e-mails go out at 08:00). Pure functions.
 */
import { sofiaTime } from "./batches";
import { businessDay } from "./kummies";

export const COMEBACK_KINDS = ["album", "single", "mv", "preorder"] as const;
export type ComebackKind = (typeof COMEBACK_KINDS)[number];

export const QUIET_FROM_HOUR = 22;
export const QUIET_UNTIL_HOUR = 8;

function sofiaHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hourCycle: "h23" }).format(
      now,
    ),
  );
}

/** 22:00–08:00 in Sofia: no notifications (CLAUDE.md). */
export function inQuietHours(now: Date): boolean {
  const hour = sofiaHour(now);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}

/** When a notification decided now may go out: now, or 08:00 Sofia time after quiet hours. */
export function nextSendTime(now: Date): Date {
  if (!inQuietHours(now)) return now;
  const [y, m, d] = businessDay(now).split("-").map(Number) as [number, number, number];
  // After 22:00 the e-mail waits for the next morning; after midnight, for this morning.
  const morning = sofiaTime(y, m, d, QUIET_UNTIL_HOUR);
  return sofiaHour(now) >= QUIET_FROM_HOUR ? sofiaTime(y, m, d + 1, QUIET_UNTIL_HOUR) : morning;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ComebackDraft = {
  groupId: string;
  kind: string;
  title: { bg: string; en: string };
  date: string;
  /** "HH:MM" Bulgarian time, when known. */
  time: string | null;
  sourceName: string;
  sourceUrl: string;
};

export type ComebackProblem =
  | { code: "missing_title"; locale: "bg" | "en" }
  | { code: "missing_group" | "bad_kind" | "bad_date" | "bad_time" | "missing_source" | "bad_source_url" };

/** What stops a comeback entry from being published: both languages, a real date and a source. */
export function comebackProblems(entry: ComebackDraft): ComebackProblem[] {
  const problems: ComebackProblem[] = [];
  if (!entry.groupId) problems.push({ code: "missing_group" });
  if (!(COMEBACK_KINDS as readonly string[]).includes(entry.kind)) problems.push({ code: "bad_kind" });
  for (const locale of ["bg", "en"] as const)
    if (!entry.title[locale].trim()) problems.push({ code: "missing_title", locale });
  const [y, m, d] = entry.date.split("-").map(Number);
  const real =
    DAY.test(entry.date) &&
    new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 0)).toISOString().startsWith(entry.date);
  if (!real) problems.push({ code: "bad_date" });
  if (entry.time !== null && !TIME.test(entry.time)) problems.push({ code: "bad_time" });
  if (!entry.sourceName.trim()) problems.push({ code: "missing_source" });
  if (!/^https:\/\/[^\s<>"]+\.[^\s<>"]+$/.test(entry.sourceUrl)) problems.push({ code: "bad_source_url" });
  return problems;
}

/** A published entry whose date or time changed: followers get one short correction. */
export function comebackMoved(
  before: { date: string; time: string | null },
  after: { date: string; time: string | null },
): boolean {
  return before.date !== after.date || before.time !== after.time;
}

/** Upcoming from the Bulgarian day `today` (inclusive); older entries are archived. */
export function comebackUpcoming(entry: { date: string }, today: string): boolean {
  return entry.date >= today;
}
