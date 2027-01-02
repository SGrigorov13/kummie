import type { DeliveryWindow } from "@kummie/contracts";
import { contentLocale, localized, badgeSpec, DEFAULT_MARKETS, formatDeliveryWindow } from "@kummie/core";
import { countryNames, t } from "@kummie/i18n";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { FreeShippingNote } from "@/components/FreeShippingNote";
import { PreOrderNote } from "@/components/PreOrderNote";
import { ArticleList } from "@/components/ArticleView";
import { ContentLangNote, StaffText } from "@/components/StaffText";
import { ProductPhoto, ProductShot } from "@/components/ProductShot";
import { catalogue, subcategoryIndex, tryCatalogue } from "@/lib/catalogue-server";
import { JsonLd } from "@/components/JsonLd";
import { href, localeParam } from "@/lib/paths";
import { absolute, alternates, breadcrumbs, shareCard } from "@/lib/seo";
import { ProductActions } from "./ProductActions";
import { ChosenPrice, VersionChoice } from "./VersionChoice";

/** The photo column is 5/12 of the page from 768 px (max ~1200 px wide), the full width below. */
const PRODUCT_SIZES = "(min-width: 768px) min(42vw, 500px), 100vw";
const THUMB_SIZES = "(min-width: 768px) 140px, 33vw";

type Props = { params: Promise<{ locale: string; id: string }> };

/** Rendered on first visit and refreshed every minute, so newly published products appear by themselves. */
// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

const SLUG = /^[a-z0-9-]{1,80}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  if (!SLUG.test(id)) return {};
  const product = await tryCatalogue(() => catalogue.getProduct(id));
  if (!product) return {};
  const loc = localeParam(locale);
  const image = product.images[0];
  return {
    title: product.title,
    description: localized(product.summary, loc).text,
    alternates: alternates(loc, `/shop/${product.slug}`),
    ...shareCard({
      locale: loc,
      title: product.title,
      description: localized(product.summary, loc).text,
      path: `/shop/${product.slug}`,
      image: image
        ? { url: image.url, width: image.width, height: image.height, alt: localized(image.alt, loc).text }
        : null,
    }),
  };
}

/**
 * Product page. Renders every GPSR Art. 19 field: exact version, sourcing classification, dispatch
 * estimate, delivery regions, manufacturer, EU responsible person, safety information/warnings and
 * return exceptions — with an explicit "none" line instead of hiding an empty field.
 */
export default async function ProductPage({ params }: Props) {
  const { locale: rawLocale, id } = await params;
  const locale = localeParam(rawLocale);
  if (!SLUG.test(id)) notFound();
  const [product, categories, trader] = await Promise.all([
    tryCatalogue(() => catalogue.getProduct(id)),
    tryCatalogue(() => catalogue.listCategories()),
    tryCatalogue(() => catalogue.traderInfo()),
  ]);
  // Delivery estimates only for the open markets (D-102).
  const markets = trader?.markets ?? DEFAULT_MARKETS;
  if (!product) {
    return (
      <div className="wrap section narrow">
        <p className="notice">{t(locale, "shop.offline")}</p>
      </div>
    );
  }

  const sub = subcategoryIndex(categories?.items ?? []).get(product.subcategoryId);
  const { compliance } = product;
  const hasSafety = Boolean(compliance.safetyInfo) || compliance.warnings.length > 0;
  const versions = product.variants.map((v) => v.version).join(" · ");
  // Articles that place one of this product's versions in their text (both sections, newest first).
  const related = (
    await Promise.all(
      (["magazine", "teen"] as const).flatMap((section) =>
        product.variants.map((v) =>
          tryCatalogue(() =>
            catalogue.listArticles({ section, locale: contentLocale(locale), limit: 3, sku: v.sku }),
          ),
        ),
      ),
    )
  )
    .flatMap((list) => list?.items ?? [])
    .filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i)
    .slice(0, 3);

  const path = href(locale, `/shop/${product.slug}`);
  const crumbs = [
    { name: "KUMMIE", path: href(locale) },
    { name: t(locale, "shop"), path: href(locale, "/shop") },
    ...(sub
      ? [
          {
            name: sub[locale],
            path: href(locale, `/shop?cat=${sub.category.id}&sub=${product.subcategoryId}`),
          },
        ]
      : []),
    { name: product.title, path },
  ];
  const structured = {
    "@graph": [
      {
        "@type": "Product",
        name: product.title,
        description: localized(product.summary, locale).text,
        url: absolute(path),
        sku: product.variants[0]?.sku,
        ...(product.images.length ? { image: product.images.map((i) => i.url) } : {}),
        ...(product.sourcing === "KUMMIE_ORIGINAL" ? { brand: { "@type": "Brand", name: "KUMMIE" } } : {}),
        // Exclusive Exchange items are not sold for money: no price offer (D-080).
        ...(product.exchangeOnly
          ? {}
          : {
              offers: product.variants.map((v) => ({
                "@type": "Offer",
                sku: v.sku,
                name: v.version,
                price: (v.priceCents / 100).toFixed(2),
                priceCurrency: "EUR",
                availability: v.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                itemCondition: "https://schema.org/NewCondition",
                url: absolute(path),
              })),
            }),
      },
      breadcrumbs(crumbs),
    ],
  };

  return (
    <VersionChoice variants={product.variants}>
      <div className="wrap section">
        <JsonLd data={structured} />
        <Breadcrumbs items={crumbs} locale={locale} />
        <div className="product">
          <div className="product__media">
            <ProductShot product={product} locale={locale} sizes={PRODUCT_SIZES} eager />
            {product.images.length > 1 ? (
              <div className="product__more">
                {product.images.slice(1).map((image) => (
                  <ProductPhoto key={image.url} image={image} locale={locale} sizes={THUMB_SIZES} />
                ))}
              </div>
            ) : null}
          </div>
          <div className="product__info">
            <p className="label">
              {sub ? (
                <Link href={href(locale, `/shop?cat=${sub.category.id}&sub=${product.subcategoryId}`)}>
                  {sub[locale]}
                </Link>
              ) : null}
              {product.groupName ? ` · ${product.groupName}` : ""}
            </p>
            <h1 className="product__title">{product.title}</h1>
            <div className="badges">
              <Badge id={product.sourcing} locale={locale} />
              {product.stateBadge ? <Badge id={product.stateBadge} locale={locale} /> : null}
            </div>
            {product.isDemo ? <p className="demo-line">{t(locale, "demo")}</p> : null}
            <ChosenPrice exchangeOnly={product.exchangeOnly} />
            {product.exchangeOnly ? <p className="muted">{t(locale, "exchange.rules")}</p> : null}
            <p className="muted price-note">
              {t(locale, "priceNote", { countries: countryNames(locale, markets) })}{" "}
              {t(locale, "deliveryFrom")} <FreeShippingNote />
            </p>
            <p>
              <StaffText value={product.summary} locale={locale} />
            </p>
            {product.preOrder ? (
              <PreOrderNote
                releaseDate={product.releaseDate}
                windows={product.deliveryWindows}
                estimate={compliance.dispatchEstimate}
              />
            ) : null}
            <ProductActions
              slug={product.slug}
              exchangeOnly={product.exchangeOnly}
              preOrder={product.preOrder}
            />
            <ul className="calm">
              <li>{t(locale, "trust.withdrawal")}</li>
              <li>{t(locale, "guarantee")}</li>
              <li>{t(locale, "trust.noCustoms")}</li>
            </ul>

            <h2 className="h3">{t(locale, "facts")}</h2>
            <dl className="facts">
              <div>
                <dt>{t(locale, "version")}</dt>
                <dd>{versions}</dd>
              </div>
              <div>
                <dt>{t(locale, "sourcing")}</dt>
                <dd>
                  {badgeSpec(product.sourcing)[locale]} — {t(locale, `sourcing.${product.sourcing}`)}
                </dd>
              </div>
              <div>
                <dt>{t(locale, "dispatch")}</dt>
                <dd>
                  {product.deliveryWindows.BG ? (
                    <>
                      {markets
                        .filter((c) => product.deliveryWindows[c] && compliance.deliveryRegions.includes(c))
                        .map((c) => (
                          <span key={c} style={{ display: "block" }}>
                            {t(locale, "delivery.expectedTo", {
                              country: t(locale, `country.${c}`),
                              window: formatDeliveryWindow(
                                product.deliveryWindows[c] as DeliveryWindow,
                                locale,
                              ),
                            })}
                          </span>
                        ))}
                      <span className="muted" style={{ display: "block" }}>
                        {t(locale, "delivery.note")}
                      </span>
                    </>
                  ) : (
                    <StaffText value={compliance.dispatchEstimate} locale={locale} />
                  )}
                </dd>
              </div>
              <div>
                <dt>{t(locale, "regions")}</dt>
                <dd>
                  {compliance.deliveryRegions.map((country) => t(locale, `country.${country}`)).join(", ")}
                </dd>
              </div>
              <div>
                <dt>{t(locale, "maker")}</dt>
                <dd>{compliance.manufacturer}</dd>
              </div>
              <div>
                <dt>{t(locale, "responsible")}</dt>
                <dd>{compliance.euResponsiblePerson}</dd>
              </div>
              <div>
                <dt>{t(locale, "safety")}</dt>
                <dd>
                  {hasSafety ? (
                    <ul className="plain">
                      {compliance.safetyInfo ? (
                        <li>
                          <StaffText value={compliance.safetyInfo} locale={locale} />
                        </li>
                      ) : null}
                      {compliance.warnings.map((warning) => (
                        <li key={warning.en}>
                          <StaffText value={warning} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    t(locale, "noWarnings")
                  )}
                </dd>
              </div>
              <div>
                <dt>{t(locale, "returnsNote")}</dt>
                <dd>
                  {compliance.returnExceptions.length > 0 ? (
                    <ul className="plain">
                      {compliance.returnExceptions.map((note) => (
                        <li key={note.en}>
                          <StaffText value={note} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    t(locale, "noReturnExceptions")
                  )}
                </dd>
              </div>
            </dl>
            {related.length > 0 ? (
              <section>
                <h2 className="h3">{t(locale, "article.related")}</h2>
                <ContentLangNote locale={locale} />
                <ArticleList items={related} locale={locale} />
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </VersionChoice>
  );
}
