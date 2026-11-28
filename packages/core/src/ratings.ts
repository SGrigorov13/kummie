/**
 * Order ratings (M2 item 19, D-064, D-066, D-072): every delivered order can be rated 1–5 stars.
 * Low ratings reach the staff at once so mistakes are put right; compensation never depends on the
 * rating and ratings are never bought or filtered. Pure functions.
 */
import { addDays } from "./kummies";

/** Days after delivery in which the customer can rate (and change the rating). */
export const RATING_WINDOW_DAYS = 30;
/** 1–3 stars: staff are told at once. */
export const LOW_RATING_MAX = 3;

export function isLowRating(stars: number): boolean {
  return stars <= LOW_RATING_MAX;
}

export function ratingOpenUntil(deliveredDay: string): string {
  return addDays(deliveredDay, RATING_WINDOW_DAYS);
}

/** Average (one decimal) and how many ratings have 1…5 stars. Every rating counts — no filtering. */
export function ratingSummary(stars: readonly number[]): {
  count: number;
  average: number | null;
  distribution: [number, number, number, number, number];
} {
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const s of stars) {
    if (!Number.isInteger(s) || s < 1 || s > 5) throw new Error(`Invalid rating ${s}`);
    distribution[s - 1] = (distribution[s - 1] ?? 0) + 1;
  }
  const count = stars.length;
  const average = count === 0 ? null : Math.round((stars.reduce((a, b) => a + b, 0) / count) * 10) / 10;
  return { count, average, distribution };
}
