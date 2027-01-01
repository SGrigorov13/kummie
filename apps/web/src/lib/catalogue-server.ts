import { ApiRequestError, createApiClient, type Category } from "@kummie/contracts";
import { unstable_cache } from "next/cache";
import { notFound } from "next/navigation";

/**
 * Catalogue client for server components. The web server may reach the API by an internal
 * address (API_INTERNAL_URL); otherwise the public one. Answers are cached for a minute (ISR), so a
 * product published in the admin shows up within about a minute without a rebuild.
 */
export const REVALIDATE_SECONDS = 60;

/**
 * One API answer, kept for a minute. "Not found" is kept like any other answer: Next's own fetch cache
 * ignores it and would go on serving the old page of a product that was unpublished or hidden. Any
 * other failure throws, so the last good answer stays.
 */
const cachedGet = unstable_cache(
  async (url: string) => {
    const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
    if (!response.ok && response.status !== 404) throw new Error(`API answered HTTP ${response.status}`);
    return { status: response.status, body: await response.text() };
  },
  ["catalogue"],
  { revalidate: REVALIDATE_SECONDS },
);

export const catalogue = createApiClient({
  // || rather than ??: an empty value in .env means "not set".
  baseUrl: process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
  fetch: async (input) => {
    const { status, body } = await cachedGet(String(input));
    return new Response(body, { status });
  },
});

/** Runs a catalogue call; null when the API is not reachable (the page shows a short notice). */
export async function tryCatalogue<T>(call: () => Promise<T>): Promise<T | null> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    return null;
  }
}

/**
 * Whether the shop is hidden (D-103), refreshed every minute. Unknown (API not reachable, as in the
 * CI build) counts as open: the browser corrects it from the API (lib/shop.tsx).
 */
export async function isShopHidden(): Promise<boolean> {
  try {
    return (await catalogue.traderInfo()).shopHidden;
  } catch {
    return false;
  }
}

/** Subcategory id → its category and names (for labels and links). */
export function subcategoryIndex(categories: readonly Category[]) {
  const index = new Map<string, { category: Category; bg: string; en: string; ro: string }>();
  for (const category of categories) {
    for (const sub of category.subcategories)
      index.set(sub.id, { category, bg: sub.bg, en: sub.en, ro: sub.ro });
  }
  return index;
}
