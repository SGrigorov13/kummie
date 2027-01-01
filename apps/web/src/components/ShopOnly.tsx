"use client";

import type { ReactNode } from "react";
import { useShopHidden } from "@/lib/shop";

/**
 * Content that exists only while the shop is open to visitors (D-103). Pages also check on the
 * server; this covers a page built before the switch was turned.
 */
export function ShopOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return useShopHidden() ? fallback : children;
}
