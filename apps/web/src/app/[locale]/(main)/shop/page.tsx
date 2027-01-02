import { ProductSort } from "@kummie/contracts";
import { DEFAULT_MARKETS, GENERATIONS } from "@kummie/core";
import { countryNames, t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { FreeShippingNote } from "@/components/FreeShippingNote";
import { JsonLd } from "@/components/JsonLd";
import { ProductCard } from "@/components/ProductCard";
import { catalogue, isShopHidden, tryCatalogue } from "@/lib/catalogue-server";
import { href, localeParam } from "@/lib/paths";
import { ShopFilters } from "./ShopView";
import { alternates, breadcrumbs } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const PAGE_SIZE = 24;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "shop"), alternates: alternates(locale, "/shop") };
}

/**
 * The shop: published products from the API, filtered by category → subcategory, group, generation,
 * in stock, limited and search, in the chosen order — all in the URL, so a filtered list can be shared and the back button works.
 */
export default async function ShopPage({ params, searchParams }: Props) {
  const locale = localeParam((await params).locale);
  const query = await searchParams;
  // After the query is read, so the page is never built as a fixed 404 (D-103).
  if (await isShopHidden()) notFound();
  const cat = one(query.cat) || undefined;
  const sub = one(query.sub) || undefined;
  const genNumber = Number(one(query.gen));
  const gen = (GENERATIONS as readonly number[]).includes(genNumber) ? genNumber : undefined;
  const limited = one(query.limited) === "1";
  const group = one(query.group) || undefined;
  const inStock = one(query.inStock) === "1";
  const sort = ProductSort.safeParse(one(query.sort)).data;
  const q = one(query.q).trim().slice(0, 100) || undefined;
  const page = Math.max(1, Number(one(query.page)) || 1);

  const [categories, groups, trader, limitedList, list] = await Promise.all([
    tryCatalogue(() => catalogue.listCategories()),
    tryCatalogue(() => catalogue.listGroups(true)),
    tryCatalogue(() => catalogue.traderInfo()),
    tryCatalogue(() => catalogue.listProducts({ limited: true, pageSize: 1 })),
    tryCatalogue(() =>
      catalogue.listProducts({
        ...(cat ? { cat } : {}),
        ...(sub ? { sub } : {}),
        ...(gen ? { gen } : {}),
        ...(group ? { group } : {}),
        ...(limited ? { limited: true } : {}),
        ...(inStock ? { inStock: true } : {}),
        ...(sort ? { sort } : {}),
        ...(q ? { q } : {}),
        page,
        pageSize: PAGE_SIZE,
      }),
    ),
  ]);

  const pages = list ? Math.max(1, Math.ceil(list.total / PAGE_SIZE)) : 1;
  const pageHref = (n: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (key !== "page" && one(value)) next.set(key, one(value));
    if (n > 1) next.set("page", String(n));
    const search = next.toString();
    return href(locale, `/shop${search ? `?${search}` : ""}`);
  };

  const category = categories?.items.find((c) => c.id === cat);
  const path = [
    { name: "KUMMIE", path: href(locale) },
    { name: t(locale, "shop"), path: href(locale, "/shop") },
    ...(category ? [{ name: category[locale], path: href(locale, `/shop?cat=${category.id}`) }] : []),
  ];

  return (
    <div className="wrap section">
      <JsonLd data={breadcrumbs(path)} />
      <Breadcrumbs items={path} locale={locale} />
      <h1>{t(locale, "shop")}</h1>
      <p className="lede">{t(locale, "shop.lead")}</p>
      <ul className="trust" tabIndex={0} aria-label={t(locale, "trust.label")}>
        <li>
          {t(locale, "trust.price", { countries: countryNames(locale, trader?.markets ?? DEFAULT_MARKETS) })}
        </li>
        <li>
          <FreeShippingNote />
        </li>
        <li>{t(locale, "trust.withdrawal")}</li>
        <li>{t(locale, "trust.sourcing")}</li>
      </ul>
      <ShopFilters
        categories={categories?.items ?? []}
        groups={(groups?.items ?? []).toSorted((a, b) => a.name.localeCompare(b.name))}
        hasLimited={(limitedList?.total ?? 0) > 0}
      />
      {list === null ? (
        <p className="notice">{t(locale, "shop.offline")}</p>
      ) : (
        <>
          <p className="muted" role="status">
            {t(locale, "results", { count: list.total })}
          </p>
          {list.items.length === 0 ? (
            <p>{t(locale, "none")}</p>
          ) : (
            <div className="grid">
              {list.items.map((product) => (
                <ProductCard key={product.slug} product={product} locale={locale} />
              ))}
            </div>
          )}
          {pages > 1 ? (
            <nav className="row" aria-label={t(locale, "shop.pages")}>
              {page > 1 ? (
                <Link className="btn btn--secondary btn--small" href={pageHref(page - 1)}>
                  {t(locale, "shop.prev")}
                </Link>
              ) : null}
              <span className="muted">{t(locale, "shop.pageOf", { page, pages })}</span>
              {page < pages ? (
                <Link className="btn btn--secondary btn--small" href={pageHref(page + 1)}>
                  {t(locale, "shop.next")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
