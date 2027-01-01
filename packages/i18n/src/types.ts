import type { bg } from "./bg";

export type Locale = "bg" | "en" | "ro";

/** Every message key. The Bulgarian file defines the set. */
export type MessageKey = keyof typeof bg;

export type Messages = { readonly [K in MessageKey]: string };

/** In the product page's scope, although it starts with "article.". */
type RoInScope = "article.related";

/**
 * Keys without Romanian at launch (D-115, D-120): the Magazine, articles, polls, quizzes and
 * Chingu Desk; the internal screens (admin, /dev) and the mobile app. On `ro` they show in English,
 * inside blocks marked with a language label. Everything else must have a Romanian text: the type
 * of `ro.ts` and a test check it. To translate a key, remove it from here and add it to `ro.ts`.
 */
export type RoFallbackKey = Exclude<
  | Extract<
      MessageKey,
      | `admin.${string}`
      | `dev.${string}`
      | `mobile.${string}`
      | `article.${string}`
      | `poll.${string}`
      | `quiz.${string}`
    >
  | "magazineLead"
  | "teenNote"
  | "langSwitch",
  RoInScope
>;

export type RoMessages = { readonly [K in Exclude<MessageKey, RoFallbackKey>]: string };
