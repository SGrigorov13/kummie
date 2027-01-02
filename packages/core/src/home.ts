/**
 * What the home page shows (document 2, step 2.4; D-114, task D17). Pure rules: the API brings the
 * data, these pick from it. The middle hero card is always "Доведи приятел".
 */

/** Products in "Нови и предзаказ". */
export const HOME_PRODUCTS = 4;
/** One large article and two small ones. */
export const HOME_ARTICLES = 3;
/** Rows of the comeback calendar on the home page. */
export const HOME_COMEBACKS = 3;
/** Rows of "Концерти в Европа". */
export const HOME_CONCERTS = 3;
export const HOME_GROUPS = 6;

/** The pinned product while it is published, else the newest KUMMIE Original in stock, else the newest in stock. */
export function heroProduct<P>(input: {
  pinned: P | null;
  newestOriginal: P | null;
  newest: P | null;
}): P | null {
  return input.pinned ?? input.newestOriginal ?? input.newest;
}

/**
 * The pinned event while it is still ahead, else the nearest one that matters to a buyer: a comeback
 * with a pre-order or a concert in Europe. `events` are published and sorted by date.
 */
export function heroEvent<E extends { id: string; kind: string; date: string }>(
  pinnedId: string | null,
  events: readonly E[],
  today: string,
): E | null {
  const ahead = events.filter((e) => e.date >= today);
  return (
    ahead.find((e) => e.id === pinnedId) ??
    ahead.find((e) => e.kind === "preorder" || e.kind === "concert") ??
    null
  );
}

export type HeroSide<P, E, A> =
  { kind: "product"; product: P } | { kind: "event"; event: E } | { kind: "article"; article: A };

/**
 * The left and right hero cards with their fallbacks: no product, or a hidden shop (D-103), turns the
 * left card into an article; no event turns the right one into an article. The same article is never
 * shown twice, and a card with nothing to show is left out.
 */
export function heroSides<P, E, A>(input: {
  shopHidden: boolean;
  product: P | null;
  event: E | null;
  /** Newest first. */
  articles: readonly A[];
}): { left: HeroSide<P, E, A> | null; right: HeroSide<P, E, A> | null } {
  const spare = [...input.articles];
  const nextArticle = (): HeroSide<P, E, A> | null => {
    const article = spare.shift();
    return article === undefined ? null : { kind: "article", article };
  };
  const left: HeroSide<P, E, A> | null =
    input.product !== null && !input.shopHidden ? { kind: "product", product: input.product } : nextArticle();
  const right: HeroSide<P, E, A> | null =
    input.event !== null ? { kind: "event", event: input.event } : nextArticle();
  return { left, right };
}

/** The products chosen in the admin first, then the newest ones, without repeats. */
export function homeProducts<P extends { slug: string }>(
  chosen: readonly P[],
  newest: readonly P[],
  limit = HOME_PRODUCTS,
): P[] {
  const seen = new Set<string>();
  return [...chosen, ...newest]
    .filter((p) => (seen.has(p.slug) ? false : (seen.add(p.slug), true)))
    .slice(0, limit);
}
