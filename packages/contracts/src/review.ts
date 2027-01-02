import { z } from "zod";

/**
 * A reviewer sent the text back with a note (D-127). `fixedAt` is set once it has been corrected
 * and waits for another look; publishing or confirming clears the whole entry.
 */
export const Review = z.object({
  note: z.string(),
  returnedAt: z.string(),
  fixedAt: z.string().nullable(),
});
export type Review = z.infer<typeof Review>;

export const ReturnInput = z.object({ note: z.string().trim().min(3).max(2000) });
export type ReturnInput = z.infer<typeof ReturnInput>;
