import type { Locale } from "@kummie/core";
import type { MetadataRoute } from "next";
import { LEGAL_PAGES } from "@/components/Footer";
import { catalogue, isShopHidden } from "@/lib/catalogue-server";
import { href } from "@/lib/paths";
import { SITE_URL } from "@/lib/seo";

// Rebuilt at most once an hour (ISR): new products, articles and group pages join by themselves.
export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

/** One address with its twins in the other languages (hreflang inside the sitemap). */
function entry(paths: Partial<Record<Locale, string>>, lastModified?: string | null): Entry[] {
  const languages = Object.fromEntries(
    Object.entries(paths).map(([locale, path]) => [locale, `${SITE_URL}${href(locale as Locale, path)}`]),
  );
  return Object.values(languages).map((url) => ({
    url,
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  }));
}

/** Pages in all three languages. */
const same = (path: string) => ({ bg: path, en: path, ro: path });
/** Magazine and Chingu Desk: no Romanian text yet, so their /ro/ pages are not listed (D-115). */
const bgEn = (path: string) => ({ bg: path, en: path });

/**
 * sitemap.xml (M4 part 3): public pages only — shop, products, articles in Bulgarian and English, checked
 * group pages, the calendar, the Club and the legal texts. Account, cart and checkout pages are not
 * listed (and robots.txt keeps crawlers out of them).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const out: MetadataRoute.Sitemap = [];
  // A hidden shop (D-103) is not listed; its products are already left out by the API.
  const shop = (await isShopHidden()) ? [] : ["/shop"];
  for (const path of [
    "",
    ...shop,
    "/groups",
    "/calendar",
    "/club",
    "/club/tombola",
    "/legal/delivery",
    "/legal/cookies",
    "/about",
    "/contacts",
    "/concerts",
  ])
    out.push(...entry(same(path)));
  for (const path of ["/magazine", "/teen"]) out.push(...entry(bgEn(path)));
  for (const page of LEGAL_PAGES) out.push(...entry(same(`/legal/${page}`)));

  try {
    for (let page = 1; page <= 50; page++) {
      const list = await catalogue.listProducts({ page, pageSize: 100 });
      for (const product of list.items) out.push(...entry(same(`/shop/${product.slug}`)));
      if (page * list.pageSize >= list.total) break;
    }
    for (const section of ["magazine", "teen"] as const) {
      const [bg, en] = await Promise.all([
        catalogue.listArticles({ section, locale: "bg", limit: 50 }),
        catalogue.listArticles({ section, locale: "en", limit: 50 }),
      ]);
      for (const article of bg.items) {
        const english = en.items.find((a) => a.id === article.id);
        if (english)
          out.push(
            ...entry(
              { bg: `/${section}/${article.slug}`, en: `/${section}/${english.slug}` },
              article.publishedAt,
            ),
          );
      }
    }
    const groups = await catalogue.listGroups();
    for (const group of groups.items.filter((g) => !g.editorialCheck))
      out.push(...entry(same(`/groups/${group.id}`)));
    const [ahead, past] = await Promise.all([catalogue.listConcerts(), catalogue.listConcerts(true)]);
    for (const slug of new Set([...ahead.items, ...past.items].map((c) => c.tourSlug)))
      out.push(...entry(same(`/concerts/${slug}`)));
  } catch {
    // The API is not reachable: the static pages are still listed; the rest joins on the next build.
  }
  return out;
}
