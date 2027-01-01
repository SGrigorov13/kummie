import { z } from "zod";
import { Review } from "./review";
import { ArticleSummary } from "./article";
import { Localized } from "./catalogue";
import { ConcertDate } from "./concerts";

export const GroupLink = z.object({
  label: z.string().trim().min(1).max(80),
  url: z
    .string()
    .trim()
    .max(500)
    .regex(/^https:\/\/[^\s<>"]+\.[^\s<>"]+$/),
});

export const ComebackKind = z.enum(["album", "single", "mv", "preorder"]);

/** A comeback for readers: always with its source (never invented, CLAUDE.md). */
export const Comeback = z.object({
  id: z.string(),
  groupId: z.string(),
  groupName: z.string(),
  /** The group page is public (editorial check done). */
  groupPage: z.boolean(),
  kind: ComebackKind,
  title: z.string(),
  date: z.string(),
  /** "HH:MM" Bulgarian time, when known. */
  time: z.string().nullable(),
  sourceName: z.string(),
  sourceUrl: z.string(),
});
export type Comeback = z.infer<typeof Comeback>;
export const ComebackList = z.object({ items: z.array(Comeback) });
export type ComebackList = z.infer<typeof ComebackList>;

/** The public group page: facts as text, official links, next comebacks and articles. */
export const GroupPage = z.object({
  id: z.string(),
  name: z.string(),
  aka: z.string().nullable(),
  generation: z.number().int(),
  agency: z.string(),
  debutDate: z.string().nullable(),
  fandom: z.string(),
  colors: z.string(),
  lightstick: z.string(),
  members: z.array(z.string()),
  description: z.string(),
  links: z.array(GroupLink),
  comebacks: z.array(Comeback),
  /** Upcoming dates in Europe. */
  concerts: z.array(ConcertDate),
  articles: z.array(ArticleSummary),
});
export type GroupPage = z.infer<typeof GroupPage>;

// ---------- Admin ----------

export const AdminGroupSummary = z.object({
  id: z.string(),
  name: z.string(),
  generation: z.number().int(),
  editorialCheck: z.boolean(),
  review: Review.nullable(),
});
export const AdminGroupList = z.object({ items: z.array(AdminGroupSummary) });
export type AdminGroupList = z.infer<typeof AdminGroupList>;

export const GroupInput = z.object({
  name: z.string().trim().min(1).max(80),
  aka: z.string().trim().max(80).nullable(),
  generation: z.number().int().min(1).max(5),
  agency: z.string().trim().max(120),
  debutDate: z.iso.date().nullable(),
  fandom: z.string().trim().max(80),
  colors: z.string().trim().max(200),
  lightstick: z.string().trim().max(200),
  members: z.array(z.string().trim().min(1).max(60)).max(30),
  description: z.object({ bg: z.string().trim().max(2000), en: z.string().trim().max(2000) }),
  links: z.array(GroupLink).max(12),
  /** Confirmed by an editor: the group page becomes public (D-012). */
  checked: z.boolean(),
});
export type GroupInput = z.infer<typeof GroupInput>;

export const AdminGroup = GroupInput.omit({ checked: true }).extend({
  id: z.string(),
  editorialCheck: z.boolean(),
  review: Review.nullable(),
  /** Members who follow the group and get comeback e-mails. */
  followers: z.number().int(),
});
export type AdminGroup = z.infer<typeof AdminGroup>;

export const ComebackInput = z.object({
  groupId: z.string().min(1).max(80),
  kind: ComebackKind,
  title: z.object({ bg: z.string().trim().max(200), en: z.string().trim().max(200) }),
  date: z.string().max(10),
  time: z.string().max(5).nullable(),
  sourceName: z.string().trim().max(120),
  sourceUrl: z.string().trim().max(500),
});
export type ComebackInput = z.infer<typeof ComebackInput>;

export const AdminComeback = ComebackInput.extend({
  id: z.string(),
  groupName: z.string(),
  title: Localized,
  status: z.enum(["draft", "published"]),
  publishedAt: z.string().nullable(),
  corrections: z.number().int(),
  /** Members who would get the e-mail now. */
  followers: z.number().int(),
  problems: z.array(z.object({ code: z.string(), locale: z.string().optional() })),
});
export type AdminComeback = z.infer<typeof AdminComeback>;
export const AdminComebackList = z.object({ items: z.array(AdminComeback) });
export type AdminComebackList = z.infer<typeof AdminComebackList>;
