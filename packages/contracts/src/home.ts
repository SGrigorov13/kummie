import { z } from "zod";
import { ArticleSummary } from "./article";
import { Localized, ProductCard, ProductImage } from "./catalogue";
import { ConcertDate } from "./concerts";
import { Comeback } from "./groups";
import { PollView } from "./interactive";

/** A hero card (D-114): the middle one is always "referral"; the sides follow the rules in @kummie/core. */
export const HeroCard = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), product: ProductCard, available: z.boolean() }),
  z.object({
    kind: z.literal("referral"),
    /** Text from Admin → Начална страница; null = the standard copy. */
    text: z.string().nullable(),
    image: ProductImage.nullable(),
  }),
  z.object({ kind: z.literal("event"), event: Comeback }),
  z.object({ kind: z.literal("concert"), concert: ConcertDate }),
  z.object({ kind: z.literal("article"), article: ArticleSummary }),
]);
export type HeroCard = z.infer<typeof HeroCard>;

/** Every block of the home page in one answer (D17). With a hidden shop there are no products (D-103). */
export const HomePage = z.object({
  /** Left, centre, right; a side with nothing to show is left out. */
  heroCards: z.array(HeroCard).min(1).max(3),
  shopHidden: z.boolean(),
  /** "Лимитирани" is offered only when a limited product exists. */
  hasLimited: z.boolean(),
  products: z.array(ProductCard),
  comebacks: z.array(Comeback),
  concerts: z.array(ConcertDate),
  articles: z.array(ArticleSummary),
  /** The newest open poll as a guest sees it. */
  poll: PollView.nullable(),
  groups: z.array(z.object({ id: z.string(), name: z.string(), generation: z.number().int() })),
});
export type HomePage = z.infer<typeof HomePage>;

// ---------- Admin → Начална страница ----------

export const HomeSettingsInput = z.object({
  /** Product address (slug) pinned as KUMMIE Pick; null = chosen by the rule. */
  pickSlug: z.string().max(80).nullable(),
  /** Calendar entry or concert date pinned as "Следващо събитие"; null = chosen by the rule. */
  eventId: z.uuid().nullable(),
  /** Up to four products for "Нови и предзаказ"; the newest fill the rest. */
  productSlugs: z.array(z.string().max(80)).max(4),
  /**
   * Text of the "Доведи приятел" card; Bulgarian and English, or null for the standard copy.
   * Without a Romanian text the Romanian page keeps the standard one.
   */
  referralText: z
    .object({
      bg: z.string().trim().min(1).max(200),
      en: z.string().trim().min(1).max(200),
      ro: z.string().trim().max(200).optional(),
    })
    .nullable(),
  /** Description of the card's photo for people who cannot see it. */
  referralAlt: z.object({
    bg: z.string().trim().max(200),
    en: z.string().trim().max(200),
    ro: z.string().trim().max(200).optional(),
  }),
});
export type HomeSettingsInput = z.infer<typeof HomeSettingsInput>;

export const AdminHome = HomeSettingsInput.extend({
  referralAlt: Localized,
  referralImage: z.object({ url: z.string(), width: z.number().int(), height: z.number().int() }).nullable(),
});
export type AdminHome = z.infer<typeof AdminHome>;
