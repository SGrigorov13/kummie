import { Equaliser, Star } from "@kummie/brand/react";
import { badgeSpec, categoryById } from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import { PhotocardGlyph } from "@/components/Icons";
import { ProductCard } from "@/components/ProductCard";
import { ShopOnly } from "@/components/ShopOnly";
import { catalogue, isShopHidden, tryCatalogue } from "@/lib/catalogue-server";
import { JsonLd } from "@/components/JsonLd";
import { PollsSection } from "@/components/PollCard";
import { href, localeParam } from "@/lib/paths";
import { absolute, alternates } from "@/lib/seo";
import type { Metadata } from "next";

/** Refreshed every minute from the catalogue (ISR). */
// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { alternates: alternates(localeParam((await params).locale), "") };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeParam((await params).locale);
  // Newest published products; the list comes from the admin, not from code.
  const [shopHidden, latest, limitedList, readsList] = await Promise.all([
    isShopHidden(),
    tryCatalogue(() => catalogue.listProducts({ pageSize: 4 })),
    tryCatalogue(() => catalogue.listProducts({ limited: true, pageSize: 1 })),
    tryCatalogue(() => catalogue.listArticles({ section: "magazine", locale, limit: 3 })),
  ]);
  const picks = latest?.items ?? [];
  const reads = readsList?.items ?? [];
  // The pink tile is a scarcity claim, so it only appears when the data has a limited product.
  const hasLimited = (limitedList?.total ?? 0) > 0;

  return (
    <>
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "Organization",
              "@id": absolute("/#organization"),
              name: "KUMMIE",
              url: absolute(href(locale)),
              logo: absolute("/icon.svg"),
            },
            {
              "@type": "WebSite",
              name: "KUMMIE",
              url: absolute(href(locale)),
              inLanguage: locale,
              publisher: { "@id": absolute("/#organization") },
              ...(shopHidden
                ? {}
                : {
                    potentialAction: {
                      "@type": "SearchAction",
                      target: `${absolute(href(locale, "/shop"))}?q={search_term_string}`,
                      "query-input": "required name=search_term_string",
                    },
                  }),
            },
          ],
        }}
      />
      <section className="hero on-violet">
        <div className="wrap hero__grid">
          <div className="hero__copy">
            <p className="eyebrow">{t(locale, "heroKicker")}</p>
            <h1 className="display">{t(locale, "heroTitle")}</h1>
            <p className="hero__body">{t(locale, "heroBody")}</p>
            <div className="row">
              <ShopOnly
                fallback={
                  <Link className="btn" href={href(locale, "/club")}>
                    {t(locale, "clubCta")}
                  </Link>
                }
              >
                <Link className="btn" href={href(locale, "/shop")}>
                  {t(locale, "heroCta")}
                </Link>
              </ShopOnly>
              <Link className="btn btn--secondary" href={href(locale, "/magazine")}>
                {t(locale, "heroAlt")}
              </Link>
            </div>
          </div>
          <div className="hero__media" aria-hidden="true">
            <span className="shot__label">product shot</span>
            <Star className="hero__star" />
            <Equaliser height={48} />
          </div>
        </div>
      </section>

      <ShopOnly>
        <section className="wrap section" aria-labelledby="categories-title">
          <h2 id="categories-title" className="sr-only">
            {t(locale, "categoriesTitle")}
          </h2>
          <div className="tiles">
            <Link href={href(locale, "/shop?cat=albums")} className="tile tile--ink">
              <Star className="tile__glyph tile__glyph--glow" />
              <span className="tile__label">{categoryById("albums")[locale]}</span>
            </Link>
            <Link href={href(locale, "/shop?cat=concert-tour")} className="tile tile--violet">
              <Equaliser compact height={26} className="tile__glyph tile__glyph--glow" />
              <span className="tile__label">{categoryById("concert-tour")[locale]}</span>
            </Link>
            <Link href={href(locale, "/shop?cat=photocards-paper")} className="tile tile--spotlight">
              <PhotocardGlyph className="tile__glyph" />
              <span className="tile__label">{categoryById("photocards-paper")[locale]}</span>
            </Link>
            {hasLimited ? (
              <Link href={href(locale, "/shop?limited=1")} className="tile tile--pink">
                <span className="label tile__glyph">{badgeSpec("LIMITED")[locale]}</span>
                <span className="tile__label">{t(locale, "limited")}</span>
              </Link>
            ) : null}
          </div>
        </section>

        <section className="wrap section" aria-labelledby="picks-title">
          <h2 id="picks-title">{t(locale, "picks")}</h2>
          <p className="muted">{t(locale, "bundleHint")}</p>
          <div className="grid">
            {picks.map((product) => (
              <ProductCard key={product.slug} product={product} locale={locale} />
            ))}
          </div>
        </section>
      </ShopOnly>

      <section className="wrap section" aria-labelledby="magazine-title">
        <h2 id="magazine-title">{t(locale, "magazine")}</h2>
        <p className="muted">{t(locale, "magazineLead")}</p>
        <div className="list">
          {reads.map((article) => (
            <Link key={article.id} href={href(locale, `/magazine/${article.slug}`)} className="list-row">
              <span className="label">{t(locale, "guide")}</span>
              <strong>{article.title}</strong>
              <span>{article.lead}</span>
            </Link>
          ))}
        </div>
        <PollsSection limit={1} title={false} />
      </section>

      <section className="band on-ink">
        <div className="wrap">
          <h2>{t(locale, "club")}</h2>
          <p>
            <ShopOnly fallback={t(locale, "clubLeadNoShop")}>{t(locale, "clubLead")}</ShopOnly>
          </p>
          <Link className="btn" href={href(locale, "/club")}>
            {t(locale, "clubCta")}
          </Link>
        </div>
      </section>
    </>
  );
}
