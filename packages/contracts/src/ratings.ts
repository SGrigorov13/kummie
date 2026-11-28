import { z } from "zod";

/** The customer rates a delivered order (D-072). */
export const RatingRequest = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).nullable(),
});
export type RatingRequest = z.infer<typeof RatingRequest>;

/** What the customer sees of their rating in the order. */
export const OrderRating = z.object({
  stars: z.number().int(),
  comment: z.string().nullable(),
});

/** Admin → Оценки. */
export const AdminRating = z.object({
  id: z.string(),
  orderId: z.string(),
  orderNumber: z.string(),
  name: z.string(),
  email: z.string(),
  stars: z.number().int(),
  comment: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  low: z.boolean(),
  handledAt: z.string().nullable(),
  handledNote: z.string().nullable(),
});
export type AdminRating = z.infer<typeof AdminRating>;

export const RatingList = z.object({
  items: z.array(AdminRating),
  /** Over every rating — none are left out. */
  count: z.number().int(),
  average: z.number().nullable(),
  /** How many ratings have 1, 2, 3, 4 and 5 stars. */
  distribution: z.array(z.number().int()).length(5),
});
export type RatingList = z.infer<typeof RatingList>;

/** Staff record what they did about a low rating (never conditional on the rating, D-064). */
export const RatingHandledInput = z.object({ note: z.string().trim().min(3).max(1000) });
export type RatingHandledInput = z.infer<typeof RatingHandledInput>;
