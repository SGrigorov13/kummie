import { LOCALES, OFFLINE_ASSETS, OFFLINE_PAGES } from "@kummie/core";
import { href } from "@/lib/paths";

// Written once per build; the build time names the caches, so a new release drops the old ones.
export const dynamic = "force-static";

const source = (version: string) => `// KUMMIE service worker (D-121): no third-party code, no push.
const PAGES = ${JSON.stringify(`kummie-pages-${version}`)};
const ASSETS = ${JSON.stringify(`kummie-assets-${version}`)};
const OFFLINE = ${JSON.stringify(LOCALES.map((locale) => href(locale, "/offline")))};
const PAGE = new RegExp(${JSON.stringify(OFFLINE_PAGES.source)});
const ASSET = new RegExp(${JSON.stringify(OFFLINE_ASSETS.source)});
const MAX_PAGES = 30;

const isPage = (url) => url.origin === location.origin && url.search === "" && PAGE.test(url.pathname);
const good = (response) => response.ok && !response.redirected && response.type === "basic";

async function keepPage(path, response) {
  const cache = await caches.open(PAGES);
  // Written again at the end: the list stays in the order of opening.
  await cache.delete(path);
  await cache.put(path, response);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PAGES)).map((key) => cache.delete(key)));
}

async function prepareOffline(path) {
  const response = await fetch(path);
  if (!good(response)) return;
  const cache = await caches.open(ASSETS);
  const html = await response.clone().text();
  await cache.put(path, response);
  const files = new Set(html.match(/\\/_next\\/static\\/[^"'\\\\\\s)]+/g) || []);
  await Promise.all([...files].map((file) => cache.add(file).catch(() => undefined)));
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.allSettled(OFFLINE.map(prepareOffline)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("kummie-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Pages opened with a link inside the site are not full page loads: the page reports them.
self.addEventListener("message", (event) => {
  const url = new URL(String(event.data && event.data.opened), location.origin);
  if (!isPage(url)) return;
  event.waitUntil(
    fetch(url.pathname, { credentials: "omit" })
      .then((response) => (good(response) ? keepPage(url.pathname, response) : undefined))
      .catch(() => undefined),
  );
});

// Keeping a copy never delays or breaks the page: with full storage the customer still gets it.
const later = (event, work) => event.waitUntil(work.catch(() => undefined));

async function openPage(event, url) {
  const { request } = event;
  try {
    // Past the browser's own store: without a connection the customer sees it, not an old copy.
    const response = await fetch(new Request(request, { cache: "no-store" }));
    if (isPage(url) && good(response)) later(event, keepPage(url.pathname, response.clone()));
    return response;
  } catch (error) {
    const kept = isPage(url) ? await (await caches.open(PAGES)).match(url.pathname) : undefined;
    if (kept) return kept;
    const locale = url.pathname.split("/")[1];
    const path = OFFLINE.find((p) => p.startsWith("/" + locale + "/")) || OFFLINE[0];
    const offline = await (await caches.open(ASSETS)).match(path);
    if (offline) return offline;
    throw error;
  }
}

async function openAsset(event) {
  const { request } = event;
  const cache = await caches.open(ASSETS).catch(() => undefined);
  const kept = cache && (await cache.match(request).catch(() => undefined));
  if (kept) return kept;
  const response = await fetch(request);
  if (cache && good(response)) later(event, cache.put(request, response.clone()));
  return response;
}

// Anything not named here goes straight to the network and is never kept: the API, the cart,
// checkout, account and orders.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") event.respondWith(openPage(event, url));
  else if (ASSET.test(url.pathname)) event.respondWith(openAsset(event));
});
`;

export function GET() {
  return new Response(source(Date.now().toString(36)), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" },
  });
}
