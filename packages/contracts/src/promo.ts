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
  active: z.boolean(),
  /** Orders placed with it (paid, or unpaid within the last hour); cancelled and refunded excluded. */
  used: z.number().int(),
});
export const AdminPromoCodeList = z.object({ items: z.array(AdminPromoCode) });
export type AdminPromoCodeList = z.infer<typeof AdminPromoCodeList>;
