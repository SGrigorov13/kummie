"use client";

import { ApiRequestError, createApiClient, createShopClient, type Cart } from "@kummie/contracts";
import { homeCountry } from "@kummie/core";
import { localeParam } from "@/lib/paths";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/** Cart, checkout and orders (cookies on the API host, same site as the shop). */
export const shopApi = createShopClient({
  baseUrl,
  homeCountry: () => homeCountry(localeParam(window.location.pathname.split("/")[1] ?? "")),
});
/** Public catalogue, used to find the variant behind a product page. */
export const catalogueApi = createApiClient({ baseUrl });

type CartContextValue = {
  cart: Cart | null;
  count: number;
  /** Replaces the cart with a fresh copy from an API answer. */
  setCart: (cart: Cart) => void;
  refresh: () => Promise<void>;
  /** "Магазинът е скрит" (D-103): no shop links, products, cart or checkout. */
  shopHidden: boolean;
};

const CartContext = createContext<CartContextValue>({
  cart: null,
  count: 0,
  setCart: () => {},
  refresh: async () => {},
  shopHidden: false,
});

const saysHidden = (error: unknown) =>
  error instanceof ApiRequestError && error.body?.error === "shop_hidden";

/**
 * Server-side cart for the whole shop; the header count and the cart page read from here. The page
 * says whether the shop is hidden; when that is out of date, the API's answer to the cart corrects it.
 */
export function CartProvider({
  shopHidden: initialHidden,
  children,
}: {
  shopHidden: boolean;
  children: ReactNode;
}) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [shopHidden, setShopHidden] = useState(initialHidden);
  const refresh = useCallback(async () => {
    try {
      setCart(await shopApi.cart());
    } catch (error) {
      if (saysHidden(error)) setShopHidden(true);
      // API not reachable: the header shows 0 and the cart page explains.
    }
  }, []);
  useEffect(() => {
    if (initialHidden) return;
    shopApi.cart().then(setCart, (error: unknown) => {
      if (saysHidden(error)) setShopHidden(true);
    });
  }, [initialHidden]);
  const value = useMemo(
    () => ({ cart, count: cart?.count ?? 0, setCart, refresh, shopHidden }),
    [cart, refresh, shopHidden],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  return useContext(CartContext);
}

/** Whether the shop is hidden from visitors right now (D-103). */
export function useShopHidden(): boolean {
  return useContext(CartContext).shopHidden;
}

/** Reads a key from the URL fragment (#k=… for guest orders), which never reaches a server. */
export function fragmentValue(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.hash.slice(1)).get(name);
}
