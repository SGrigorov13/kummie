import { z } from "zod";

export const PromoKind = z.enum(["double_kummies", "double_value"]);
export const PromoProblem = z.enum([
  "not_started",
  "expired",
  "stopped",
  "used_up",
  "already_used",
  "not_for_you",
  "sign_in",
]);

/** The promo code in a cart (D-085). `applies`: it changes this order (otherwise it is not spent). */
export const CartPromo = z.object({
  code: z.string(),
  kind: PromoKind,
  problem: PromoProblem.nullable(),
  applies: z.boolean(),
  /** "Двойна стойност": the most the code takes off this order (null: no cap). */
  maxDiscountCents: z.number().int().nullable(),
});

export const PromoCodeRequest = z.object({ code: z.string().trim().min(1).max(40) });

// ---------- Admin ----------

export const PromoCodeInput = z
  .object({
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9-]{3,32}$/)),
    kind: PromoKind,
    note: z.string().trim().max(200).default(""),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    totalUses: z.number().int().positive().max(1_000_000).nullable(),
    onePerCustomer: z.boolean(),
    /** "Двойна стойност" only: cap on the discount per order, at least €10 (null: no cap, D-086). */
    maxDiscountCents: z.number().int().min(1000).max(1_000_000).nullable().default(null),
    /** E-mails of the members the code is for; null or empty: every member. */
    audience: z.array(z.email().max(254)).max(5000).nullable(),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), { path: ["endsAt"] });
export type PromoCodeInput = z.input<typeof PromoCodeInput>;

export const AdminPromoCode = z.object({
  id: z.string(),
  code: z.string(),
  kind: PromoKind,
  note: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  totalUses: z.number().int().nullable(),
  onePerCustomer: z.boolean(),
  audienceSize: z.number().int().nullable(),
  maxDiscountCents: z.number().int().nullable(),
  active: z.boolean(),
  /** Orders placed with it (paid, or unpaid within the last hour); cancelled and refunded excluded. */
  used: z.number().int(),
});
/** Stop/start a code, or set its cap later (the cap is decided per campaign, D-086). */
export const PromoCodeUpdate = z.object({
  active: z.boolean().optional(),
  maxDiscountCents: z.number().int().min(1000).max(1_000_000).nullable().optional(),
});
export type PromoCodeUpdate = z.infer<typeof PromoCodeUpdate>;

export const AdminPromoCodeList = z.object({ items: z.array(AdminPromoCode) });
export type AdminPromoCodeList = z.infer<typeof AdminPromoCodeList>;
