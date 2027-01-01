import { z } from "zod";
import { Localized, SiteLocale } from "./catalogue";

export const TombolaPhase = z.enum(["upcoming", "open", "closed", "drawn"]);

/** The signed-in member's own entry (null for guests). */
export const TombolaMe = z.object({
  /** Under 18 today: the entry needs a parent's confirmation. */
  minor: z.boolean(),
  entry: z
    .object({
      number: z.number().int(),
      rulesVersion: z.string(),
      /** For minors: where the parent's confirmation stands. */
      parent: z.enum(["none", "pending", "confirmed", "withdrawn", "expired"]),
      parentEmail: z.string().nullable(),
      /** Counts in the draw as things stand now. */
      counts: z.boolean(),
    })
    .nullable(),
});

export const TombolaCurrent = z.object({
  id: z.string(),
  name: z.string(),
  prizes: z.array(z.string()),
  opensAt: z.string(),
  closesAt: z.string(),
  drawAt: z.string(),
  phase: TombolaPhase,
  rules: z.string(),
  /** The language the rules are shown in: English when there is no Romanian text (D-115). */
  rulesLang: SiteLocale,
  rulesVersion: z.string(),
  /** Entries so far (transparent odds). */
  entries: z.number().int(),
  me: TombolaMe.nullable(),
});

export const TombolaResult = z.object({
  id: z.string(),
  name: z.string(),
  drawnAt: z.string(),
  validEntries: z.number().int(),
  seed: z.string(),
  winners: z.array(z.object({ prize: z.string(), number: z.number().int(), name: z.string().nullable() })),
});

/** The public tombola page: the current one and the published results. */
export const TombolaPage = z.object({
  current: TombolaCurrent.nullable(),
  results: z.array(TombolaResult),
});
export type TombolaPage = z.infer<typeof TombolaPage>;

export const TombolaEnterInput = z.object({
  rulesVersion: z.string().min(1).max(64),
  acceptRules: z.literal(true),
});
export const TombolaParentRequest = z.object({ email: z.email().max(254) });

/** What the parent sees behind the link (the token travels in the body, never in the URL). */
export const ParentTokenInput = z.object({ token: z.string().min(20).max(128) });
export const ParentConfirmInput = ParentTokenInput.extend({
  name: z.string().trim().min(2).max(120),
  declaration: z.literal(true),
});
export const ParentView = z.object({
  child: z.string(),
  tombola: z.string(),
  prizes: z.array(z.string()),
  drawAt: z.string(),
  rules: z.string(),
  rulesLang: SiteLocale,
  rulesVersion: z.string(),
  consent: z.enum(["pending", "confirmed", "withdrawn", "expired", "closed"]),
  /** Set when the minor won: the prize the parent confirms. */
  prize: z.object({ name: z.string(), confirmed: z.boolean() }).nullable(),
});
export type ParentView = z.infer<typeof ParentView>;

// ---------- Admin ----------

export const TombolaInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    prizes: z.array(Localized).min(1).max(10),
    opensAt: z.iso.datetime({ offset: true }),
    closesAt: z.iso.datetime({ offset: true }),
    drawAt: z.iso.datetime({ offset: true }),
    rules: Localized,
  })
  .refine((v) => new Date(v.closesAt) > new Date(v.opensAt), { path: ["closesAt"] })
  .refine((v) => new Date(v.drawAt) >= new Date(v.closesAt), { path: ["drawAt"] });
export type TombolaInput = z.infer<typeof TombolaInput>;

export const AdminTombolaWinner = z.object({
  id: z.string(),
  prize: z.string(),
  number: z.number().int(),
  name: z.string(),
  email: z.string(),
  minor: z.boolean(),
  parentEmail: z.string().nullable(),
  prizeConfirmedAt: z.string().nullable(),
  forfeitedAt: z.string().nullable(),
});

export const AdminTombola = z.object({
  id: z.string(),
  name: z.string(),
  prizes: z.array(Localized),
  opensAt: z.string(),
  closesAt: z.string(),
  drawAt: z.string(),
  rules: Localized,
  rulesVersion: z.string(),
  phase: TombolaPhase,
  entries: z.number().int(),
  /** Minors whose parent has not confirmed (yet). */
  waitingForParent: z.number().int(),
  drawnAt: z.string().nullable(),
  seed: z.string().nullable(),
  validEntries: z.number().int().nullable(),
  winners: z.array(AdminTombolaWinner),
});
export const AdminTombolaList = z.object({ items: z.array(AdminTombola) });
export type AdminTombolaList = z.infer<typeof AdminTombolaList>;
