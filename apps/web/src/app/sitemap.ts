import type { MetadataRoute } from "next";
import { LEGAL_PAGES } from "@/components/Footer";
import { catalogue, isShopHidden } from "@/lib/catalogue-server";
import { href } from "@/lib/paths";
import { SITE_URL } from "@/lib/seo";

// Rebuilt at most once an hour (ISR): new products, articles and group pages join by themselves.
export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

/** One address with its other-language twin (hreflang inside the sitemap). */
function entry(paths: { bg: string; en: string }, lastModified?: string | null): Entry[] {
  const languages = { bg: `${SITE_URL}${href("bg", paths.bg)}`, en: `${SITE_URL}${href("en", paths.en)}` };
  return (["bg", "en"] as const).map((locale) => ({
    url: languages[locale],
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  }));
}

const same = (path: string) => ({ bg: path, en: path });

/**
 * sitemap.xml (M4 part 3): public pages only — shop, products, articles in both languages, checked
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
    "/magazine",
    "/teen",
    "/groups",
    "/calendar",
    "/club",
    "/club/tombola",
    "/legal/delivery",
    "/legal/cookies",
    "/about",
  ])
    out.push(...entry(same(path)));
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
  } catch {
    // The API is not reachable: the static pages are still listed; the rest joins on the next build.
  }
  return out;
}
