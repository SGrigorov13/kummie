"use client";

import { useEffect, useState } from "react";
import { ShopOnly } from "@/components/ShopOnly";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";

type Kept = { path: string; title: string };

/** Pages kept on this phone, the newest first. */
async function keptPages(prefix: string): Promise<Kept[]> {
  const name = (await caches.keys()).find((key) => key.startsWith("kummie-pages-"));
  if (!name) return [];
  const cache = await caches.open(name);
  const requests = (await cache.keys())
    .filter((r) => new URL(r.url).pathname.startsWith(prefix))
    .toReversed()
    .slice(0, 6);
  return Promise.all(
    requests.map(async (request) => {
      const path = new URL(request.url).pathname;
      const html = await (await cache.match(request))?.text();
      const title = new DOMParser().parseFromString(html ?? "", "text/html").title;
      return { path, title: title.replace(/ · KUMMIE$/, "") || path };
    }),
  );
}

export function OfflineView() {
  const t = useT();
  const locale = useLocale();
  const [pages, setPages] = useState<Kept[]>([]);

  useEffect(() => {
    if ("caches" in window) keptPages(`${href(locale)}/`).then(setPages, () => undefined);
  }, [locale]);

  return (
    <>
      <ShopOnly>
        <p>{t("offline.cart")}</p>
      </ShopOnly>
      <div className="row">
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          {t("offline.retry")}
        </button>
      </div>
      {pages.length > 0 ? (
        <>
          <h2 className="h3">{t("offline.recent")}</h2>
          <ul className="sheet__links">
            {pages.map((page) => (
              <li key={page.path}>
                {/* A full page load: only that is answered from the phone without a connection. */}
                <a href={page.path}>{page.title}</a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
