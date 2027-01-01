import { CONCERT_COUNTRIES, CONCERT_SOURCES, CONCERT_STATUSES, SALE_KINDS } from "@kummie/core";
import { z } from "zod";
import { Localized } from "./catalogue";
import { Review } from "./review";

export const ConcertSale = z.object({ kind: z.enum(SALE_KINDS), date: z.string(), time: z.string() });
const TicketLink = z.object({ name: z.string(), url: z.string() });

/** One date of a published tour, always with its source and the day it was checked. */
export const ConcertDate = z.object({
  id: z.string(),
  tourSlug: z.string(),
  tourName: Localized,
  groupId: z.string(),
  groupName: z.string(),
  date: z.string(),
  /** "HH:MM" local time, when known. */
  time: z.string().nullable(),
  /** The same moment in Bulgaria. */
  homeTime: z.string().nullable(),
  country: z.enum(CONCERT_COUNTRIES),
  city: Localized,
  venue: z.string(),
  address: z.string(),
  status: z.enum(CONCERT_STATUSES),
  tickets: z.array(TicketLink),
  /** The next sale that has not opened yet. */
  nextSale: ConcertSale.nullable(),
  sourceKind: z.enum(CONCERT_SOURCES),
  sourceUrl: z.string(),
  checkedOn: z.string(),
});
export type ConcertDate = z.infer<typeof ConcertDate>;
export const ConcertList = z.object({ items: z.array(ConcertDate) });
export type ConcertList = z.infer<typeof ConcertList>;

export const TourPage = z.object({
  slug: z.string(),
  name: Localized,
  groupId: z.string(),
  groupName: z.string(),
  /** The group page is public (editorial check done). */
  groupPage: z.boolean(),
  description: Localized.nullable(),
  prices: Localized.nullable(),
  sourceKind: z.enum(CONCERT_SOURCES),
  sourceUrl: z.string(),
  checkedOn: z.string(),
  dates: z.array(ConcertDate),
  /** Sales of the upcoming dates, each once, in order. */
  sales: z.array(ConcertSale),
});
export type TourPage = z.infer<typeof TourPage>;

// ---------- Admin → Концерти ----------

const text = (max: number) => z.string().trim().max(max);
const LocalizedInput = (max: number) => z.object({ bg: text(max), en: text(max), ro: text(max).optional() });
const sourced = {
  sourceKind: z.enum(CONCERT_SOURCES),
  sourceUrl: text(500),
  checkedOn: z.iso.date().nullable(),
};

/** Incomplete entries can be saved as a draft; @kummie/core decides what stops publishing. */
export const TourDateInput = z.object({
  /** Missing for a new date. */
  id: z.uuid().optional(),
  date: z.iso.date(),
  time: text(5).nullable(),
  country: z.enum(CONCERT_COUNTRIES),
  city: LocalizedInput(80),
  venue: text(120),
  address: text(200),
  status: z.enum(CONCERT_STATUSES),
  tickets: z.array(z.object({ name: text(80), url: text(500) })).max(6),
  sales: z.array(z.object({ kind: z.enum(SALE_KINDS), date: text(10), time: text(5) })).max(6),
  ...sourced,
});
export type TourDateInput = z.infer<typeof TourDateInput>;

export const TourInput = z.object({
  groupId: z.string().min(1).max(80),
  name: LocalizedInput(120),
  description: LocalizedInput(1000).nullable(),
  prices: LocalizedInput(300).nullable(),
  ...sourced,
  dates: z.array(TourDateInput).max(60),
});
export type TourInput = z.infer<typeof TourInput>;

export const AdminTour = TourInput.extend({
  id: z.string(),
  slug: z.string(),
  groupName: z.string(),
  status: z.enum(["draft", "review", "published"]),
  review: Review.nullable(),
  updatedAt: z.string().nullable(),
  corrections: z.number().int(),
  /** Members who would get the e-mail now. */
  followers: z.number().int(),
  problems: z.array(
    z.object({ code: z.string(), locale: z.string().optional(), row: z.number().int().optional() }),
  ),
});
export type AdminTour = z.infer<typeof AdminTour>;
export const AdminTourList = z.object({ items: z.array(AdminTour) });
export type AdminTourList = z.infer<typeof AdminTourList>;
