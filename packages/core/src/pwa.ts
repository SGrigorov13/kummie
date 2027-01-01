/** The site on the phone's home screen (D-116, D-121): what may be kept offline and when to invite. */

/**
 * The only pages the service worker may keep for reading without a connection: public ones, without
 * a query. Everything else is never kept: cart, checkout, account, orders, sign-in and links with a
 * personal token. An allow-list, so a new page is private until it is added here.
 */
export const OFFLINE_PAGES =
  /^\/(bg|en|ro)(\/(shop(\/[a-z0-9-]+)?|magazine(\/(quiz\/)?[a-z0-9-]+)?|teen(\/[a-z0-9-]+)?|groups(\/[a-z0-9-]+)?|calendar|club|about|contacts|legal\/[a-z]+))?$/;
  /^\/(bg|en|ro)(\/(shop(\/[a-z0-9-]+)?|magazine(\/(quiz\/)?[a-z0-9-]+)?|teen(\/[a-z0-9-]+)?|groups(\/[a-z0-9-]+)?|calendar|club|about|legal\/[a-z]+))?$/;

/** Built files with a fingerprint in their name, fonts included, and our own icons. */
export const OFFLINE_ASSETS = /^\/(_next\/static\/.+|icons\/[a-z0-9-]+\.png|icon\.svg)$/;

export function offlineKind(pathname: string, search = ""): "page" | "asset" | null {
  if (OFFLINE_ASSETS.test(pathname)) return "asset";
  return search === "" && OFFLINE_PAGES.test(pathname) ? "page" : null;
}

export type InstallReason = "visit" | "order";

/** Kept in this browser only; no analytics. */
export type InstallState = {
  visits: number;
  /** The first paid order was made from this browser. */
  ordered: boolean;
  /** Each reason invites once. */
  shown: InstallReason[];
  /** After "Не сега": no invitation before this moment (ms). */
  snoozedUntil: number;
};

export const INSTALL_SNOOZE_DAYS = 30;
export const EMPTY_INSTALL_STATE: InstallState = { visits: 0, ordered: false, shown: [], snoozedUntil: 0 };

/**
 * Why to show "KUMMIE на началния екран" now, or null. The card sits on the bottom bar, so it never
 * comes where the bar is hidden: Teen, the cart, checkout and a product.
 */
export function installReason(
  state: InstallState,
  context: {
    pathname: string;
    now: number;
    /** Opened from the home screen already. */
    installed: boolean;
    /** The cookie banner has been answered: the two never show together. */
    cookiesAnswered: boolean;
  },
): InstallReason | null {
  if (context.installed || !context.cookiesAnswered || tabBarHiddenOn(context.pathname)) return null;
  if (context.now < state.snoozedUntil) return null;
  if (state.ordered && !state.shown.includes("order")) return "order";
  if (state.visits >= 2 && !state.shown.includes("visit")) return "visit";
  return null;
}

/** Phone bar at the bottom: hidden where a page has its own action, and on Teen (own bar). */
export function tabBarHiddenOn(pathname: string): boolean {
  return /^\/[a-z]{2}\/(teen|cart|checkout|shop\/[^/]+)(\/|$)/.test(pathname);
}
