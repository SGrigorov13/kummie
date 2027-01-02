import { Equaliser, Star } from "@kummie/brand/react";
import type { ArticleSummary, HeroCard } from "@kummie/contracts";
import { badgeSpec, categoryById, contentLocale, type Locale } from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import { ComebackList } from "@/components/ComebackList";
import { ConcertRows } from "@/components/ConcertRow";
import { HeroCards } from "@/components/HeroCards";
import { PhotocardGlyph } from "@/components/Icons";
import { ProductCard } from "@/components/ProductCard";
import { ProductPhoto } from "@/components/ProductShot";
import { ReferLink } from "@/components/ReferLink";
import { ShopOnly } from "@/components/ShopOnly";
import { ContentLangNote } from "@/components/StaffText";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { JsonLd } from "@/components/JsonLd";
import { PollCard } from "@/components/PollCard";
import { href, localeParam } from "@/lib/paths";
import { absolute, alternates } from "@/lib/seo";
import type { Metadata } from "next";
import { FollowButton } from "./groups/GroupsView";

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

/** Shown while the API is not reachable (and in the CI build): the card that needs no data. */
const STANDARD_CARDS: HeroCard[] = [{ kind: "referral", text: null, image: null }];

function ArticleTeaser({
  article,
  locale,
  large = false,
}: {
  article: ArticleSummary;
  locale: Locale;
  large?: boolean;
}) {
  const url = href(locale, `/magazine/${article.slug}`);
  return (
    <article className={large ? "teaser teaser--large" : "teaser"}>
      <Link href={url} className="teaser__media" tabIndex={-1} aria-hidden="true">
        {article.cover ? (
          <ProductPhoto
            image={article.cover}
            locale={locale}
            sizes={large ? "(min-width: 1024px) 420px, 100vw" : "128px"}
            className="teaser__photo"
          />
        ) : (
          <Star className="teaser__star" />
        )}
      </Link>
      <div className="teaser__body">
        <h3 className={large ? "h3" : "teaser__title"}>
          <Link href={url}>{article.title}</Link>
        </h3>
        {large && article.lead ? <p className="muted">{article.lead}</p> : null}
      </div>
    </article>
  );
}

/** The home page (document 2, step 2.4): every block comes in one answer, and a block without data is left out. */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeParam((await params).locale);
  const home = await tryCatalogue(() => catalogue.home(locale));
  const shopHidden = home?.shopHidden ?? false;
  const [lead, ...moreArticles] = home?.articles ?? [];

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
            <p className="hero__body">
              <ShopOnly fallback={t(locale, "heroBodyNoShop")}>{t(locale, "heroBody")}</ShopOnly>
            </p>
            <div className="row">
              <ShopOnly
                fallback={
                  <>
                    <Link className="btn" href={href(locale, "/club")}>
                      {t(locale, "clubCta")}
                    </Link>
                    <Link className="btn btn--secondary" href={href(locale, "/concerts")}>
                      {t(locale, "concert.title")}
                    </Link>
                    <Link className="btn btn--secondary" href={href(locale, "/magazine")}>
                      {t(locale, "magazine")}
                    </Link>
                  </>
                }
              >
                <Link className="btn" href={href(locale, "/shop")}>
                  {t(locale, "heroCta")}
                </Link>
                <Link className="btn btn--secondary" href={href(locale, "/concerts")}>
                  {t(locale, "concert.title")}
                </Link>
              </ShopOnly>
            </div>
          </div>
          <HeroCards cards={home?.heroCards ?? STANDARD_CARDS} locale={locale} />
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
            {home?.hasLimited ? (
              <Link href={href(locale, "/shop?limited=1")} className="tile tile--pink">
                <span className="label tile__glyph">{badgeSpec("LIMITED")[locale]}</span>
                <span className="tile__label">{t(locale, "limited")}</span>
              </Link>
            ) : null}
          </div>
        </section>

        {home && home.products.length > 0 ? (
          <section className="wrap section" aria-labelledby="new-title">
            <div className="section-head">
              <h2 id="new-title">{t(locale, "home.new")}</h2>
              <Link href={href(locale, "/shop")}>{t(locale, "home.allProducts")}</Link>
            </div>
            <div className="grid grid--home">
              {home.products.map((product) => (
                <ProductCard key={product.slug} product={product} locale={locale} />
              ))}
            </div>
          </section>
        ) : null}
      </ShopOnly>

      {home && home.comebacks.length > 0 ? (
        <section className="wrap section" aria-labelledby="calendar-title">
          <div className="section-head">
            <h2 id="calendar-title">{t(locale, "home.calendar")}</h2>
            <Link href={href(locale, "/calendar")}>{t(locale, "home.allDates")}</Link>
          </div>
          <div className="rows">
            <ComebackList items={home.comebacks} locale={locale} />
          </div>
        </section>
      ) : null}

      {home && home.concerts.length > 0 ? (
        <section className="wrap section" aria-labelledby="concerts-title">
          <div className="section-head">
            <h2 id="concerts-title">{t(locale, "home.concerts")}</h2>
            <Link href={href(locale, "/concerts")}>{t(locale, "home.allDates")}</Link>
          </div>
          <ConcertRows items={home.concerts} locale={locale} />
        </section>
      ) : null}

      {home && (lead || home.poll) ? (
        <section className="wrap section" aria-labelledby="magazine-title">
          <div className="section-head">
            <h2 id="magazine-title">{t(locale, "magazine")}</h2>
            <Link href={href(locale, "/magazine")}>{t(locale, "home.allArticles")}</Link>
          </div>
          <ContentLangNote locale={locale} />
          <div className="magazine" lang={contentLocale(locale)}>
            {lead ? <ArticleTeaser article={lead} locale={locale} large /> : null}
            {moreArticles.length > 0 ? (
              <div className="magazine__more">
                {moreArticles.map((article) => (
                  <ArticleTeaser key={article.id} article={article} locale={locale} />
                ))}
              </div>
            ) : null}
            {home.poll ? <PollCard key={home.poll.id} id={home.poll.id} initial={home.poll} refresh /> : null}
          </div>
        </section>
      ) : null}

      {home && home.groups.length > 0 ? (
        <section className="wrap section" aria-labelledby="groups-title">
          <div className="section-head">
            <h2 id="groups-title">{t(locale, "groups")}</h2>
            <Link href={href(locale, "/groups")}>{t(locale, "home.allGroups")}</Link>
          </div>
          <ul className="groups groups--home">
            {home.groups.map((group) => (
              <li key={group.id}>
                <div>
                  <Link href={href(locale, `/groups/${group.id}`)}>
                    <strong>{group.name}</strong>
                  </Link>
                  <span className="label">{t(locale, "genN", { n: group.generation })}</span>
                </div>
                <FollowButton groupId={group.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="band on-ink">
        <div className="wrap">
          <h2>{t(locale, "home.club")}</h2>
          <p>
            <ShopOnly fallback={t(locale, "clubLeadNoShop")}>{t(locale, "clubLead")}</ShopOnly>
          </p>
          <div className="row">
            <Link className="btn" href={href(locale, "/club")}>
              {t(locale, "clubCta")}
            </Link>
            <ReferLink className="btn btn--secondary">{t(locale, "referral.title")}</ReferLink>
          </div>
        </div>
      </section>
    </>
  );
}
