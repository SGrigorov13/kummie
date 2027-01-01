import { eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { settings } from "../db/schema";

/**
 * "Магазинът е скрит" (D-103, D13): switched from Admin → Готовност за продажби. While it is on, the
 * catalogue, prices, cart and checkout do not exist for visitors; content, groups, the calendar and
 * Club sign-up stay, and customers still reach the orders they already placed.
 */
export type ShopVisibility = { hidden: boolean; changedAt: string | null; changedBy: string | null };

export const SHOP_VISIBILITY_KEY = "shop_visibility";

export async function readShopVisibility(db: Database): Promise<ShopVisibility> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, SHOP_VISIBILITY_KEY));
  return (row?.value as ShopVisibility | undefined) ?? { hidden: false, changedAt: null, changedBy: null };
}

export async function isShopHidden(db: Database): Promise<boolean> {
  return (await readShopVisibility(db)).hidden;
}

export const SHOP_HIDDEN = { error: "shop_hidden", message: "The shop is not open" } as const;

/**
 * Shop routes that answer 503 `shop_hidden` while the shop is hidden. Everything about an existing
 * order (status, cancel, invoice, return, complaint, rating) stays open; only a new payment does not.
 */
export function needsOpenShop(routeUrl: string): boolean {
  return (
    routeUrl === "/cart" ||
    routeUrl.startsWith("/cart/") ||
    routeUrl === "/checkout" ||
    routeUrl === "/orders/:id/pay" ||
    routeUrl.startsWith("/club-drops/")
  );
}
