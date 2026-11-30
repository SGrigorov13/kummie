import { z } from "zod";

/** One limited Club Drop item as members see it (D-081). */
export const ClubDropItem = z.object({
  variantId: z.string(),
  slug: z.string(),
  title: z.string(),
  version: z.string(),
  kummiesPrice: z.number().int(),
  unitLimit: z.number().int(),
  /** Real units left (never invented, CLAUDE.md). */
  remaining: z.number().int(),
});

/** The page behind the Club Drop link. */
export const ClubDropView = z.object({
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  open: z.boolean(),
  items: z.array(ClubDropItem),
});
export type ClubDropView = z.infer<typeof ClubDropView>;

export const ClubDropInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
  })
  .refine((d) => new Date(d.endsAt) > new Date(d.startsAt), { message: "The end is before the start" });
export type ClubDropInput = z.infer<typeof ClubDropInput>;

export const ClubDropItemInput = z.object({
  /** Our variant SKU. */
  sku: z.string().trim().min(1).max(64),
  kummiesPrice: z.number().int().min(1).max(1_000_000),
  unitLimit: z.number().int().min(1).max(100_000),
});
export type ClubDropItemInput = z.infer<typeof ClubDropItemInput>;

export const AdminClubDrop = z.object({
  id: z.string(),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  open: z.boolean(),
  /** The member link (BG; the e-mail uses each member's language). */
  link: z.string(),
  emailSentAt: z.string().nullable(),
  items: z.array(
    z.object({
      sku: z.string(),
      title: z.string(),
      version: z.string(),
      kummiesPrice: z.number().int(),
      unitLimit: z.number().int(),
      sold: z.number().int(),
      remaining: z.number().int(),
    }),
  ),
});
export type AdminClubDrop = z.infer<typeof AdminClubDrop>;
export const AdminClubDropList = z.object({ items: z.array(AdminClubDrop) });
export type AdminClubDropList = z.infer<typeof AdminClubDropList>;
