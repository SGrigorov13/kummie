"use client";

/**
 * The wishlist, the collection ("Имам го") and followed groups, plus the cookie choice.
 *
 * Signed-in customers keep the lists in their account (M3 part 2, D-077): on the first load the
 * browser's lists are merged into the account and the browser keeps no copy (so nothing stays on a
 * shared device). Guests keep them in this browser's localStorage only. The Kummies live in the
 * account since M3 part 1 (`/account/kummies`).
 */
import { businessDay } from "@kummie/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { accountApi } from "./account";

export type DemoState = {
  cookies: "unknown" | "essential";
  /** Product addresses (slugs). */
  wishlist: string[];
  owned: string[];
  /** Group ids. */
  follows: string[];
};

export const initialDemoState: DemoState = {
  cookies: "unknown",
  wishlist: [],
  owned: [],
  follows: [],
};

/** Same key as before: old fields (cart, orders, the Kummies preview) are dropped on save. */
const STORAGE_KEY = "kummie-local-v3";

function load(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialDemoState;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    return {
      cookies: parsed.cookies ?? initialDemoState.cookies,
      wishlist: parsed.wishlist ?? [],
      owned: parsed.owned ?? [],
      follows: parsed.follows ?? [],
    };
  } catch {
    return initialDemoState;
  }
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

type ListKey = "wishlist" | "owned" | "follows";
const KIND: Record<ListKey, "wishlist" | "owned" | "follow"> = {
  wishlist: "wishlist",
  owned: "owned",
  follows: "follow",
};

type DemoStore = {
  state: DemoState;
  /** False during server render and the first client render (state is still the default). */
  hydrated: boolean;
  /** The lists live in the customer's account (signed in). */
  inAccount: boolean;
  /** Today's Bulgarian date (YYYY-MM-DD), set on the client after mount; "" before. */
  today: string;
  acceptEssentialCookies: () => void;
  toggleWishlist: (slug: string) => void;
  toggleOwned: (slug: string) => void;
  toggleFollow: (groupId: string) => void;
};

const Ctx = createContext<DemoStore | null>(null);

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(initialDemoState);
  const [hydrated, setHydrated] = useState(false);
  const [inAccount, setInAccount] = useState(false);
  const [today, setToday] = useState("");

  // localStorage is an external system that does not exist during server render, so the saved state
  // can only be read after mount; reading it in a lazy initialiser would break hydration.
  useEffect(() => {
    const local = load();
    // oxlint-disable-next-line react/set-state-in-effect
    setState(local);
    setToday(businessDay(new Date()));
    setHydrated(true);
    // Signed in: the browser's lists join the account's, then the account is the only copy.
    const hasLocal = local.wishlist.length + local.owned.length + local.follows.length > 0;
    const fromAccount = hasLocal
      ? accountApi.mergeLists({ wishlist: local.wishlist, owned: local.owned, follows: local.follows })
      : accountApi.lists();
    fromAccount.then(
      (lists) => {
        setInAccount(true);
        setState((s) => ({ ...s, ...lists }));
      },
      () => undefined, // a guest: the lists stay in this browser
    );
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const saved = inAccount ? { ...state, wishlist: [], owned: [], follows: [] } : state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage full or blocked: keeps working in memory.
    }
  }, [hydrated, inAccount, state]);

  const toggle = useCallback(
    (key: ListKey, id: string) => {
      const had = state[key].includes(id);
      setState((s) => ({ ...s, [key]: toggleId(s[key], id) }));
      if (!inAccount) return;
      const request = had ? accountApi.removeFromList(KIND[key], id) : accountApi.addToList(KIND[key], id);
      request.then(
        (lists) => setState((s) => ({ ...s, ...lists })),
        () => setState((s) => ({ ...s, [key]: toggleId(s[key], id) })), // undo when it failed
      );
    },
    [inAccount, state],
  );

  const api = useMemo<DemoStore>(
    () => ({
      state,
      hydrated,
      inAccount,
      today,
      acceptEssentialCookies: () => setState((s) => ({ ...s, cookies: "essential" })),
      toggleWishlist: (slug) => toggle("wishlist", slug),
      toggleOwned: (slug) => toggle("owned", slug),
      toggleFollow: (groupId) => toggle("follows", groupId),
    }),
    [hydrated, inAccount, state, today, toggle],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useDemoStore(): DemoStore {
  const store = useContext(Ctx);
  if (!store) throw new Error("useDemoStore must be used inside <DemoStoreProvider>");
  return store;
}
