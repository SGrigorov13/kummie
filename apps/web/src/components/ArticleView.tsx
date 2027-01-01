import type { ArticleProduct, ArticleSummary, ArticleView as Article } from "@kummie/contracts";
import { contentLocale, INTL_LOCALE, parseArticle, type Inline, type Locale } from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/Badge";
import { PollCard } from "@/components/PollCard";
import { Price } from "@/components/Price";
import { ContentLangNote } from "@/components/StaffText";
import { ProductPhoto } from "@/components/ProductShot";
import { JsonLd } from "@/components/JsonLd";
import { href } from "@/lib/paths";
import { absolute, breadcrumbs } from "@/lib/seo";

const ARTICLE_IMAGE_SIZES = "(min-width: 768px) 720px, 100vw";

function Inlines({ content }: { content: readonly Inline[] }): ReactNode {
  return content.map((node, i) => {
    if (node.t === "text") return node.v;
    if (node.t === "strong")
      return (
        <strong key={i}>
          <Inlines content={node.c} />
        </strong>
      );
    if (node.t === "em")
      return (
        <em key={i}>
          <Inlines content={node.c} />
        </em>
      );
    // Our own pages open in place; other sites in a new tab, without passing the referrer.
    return node.href.startsWith("/") ? (
      <Link key={i} href={node.href}>
        <Inlines content={node.c} />
      </Link>
    ) : (
      <a key={i} href={node.href} target="_blank" rel="noopener noreferrer nofollow">
        <Inlines content={node.c} />
      </a>
    );
  });
}

/** A shop product inside an article: live price and availability (never invented). */
function ProductBlock({ product, locale, teen }: { product: ArticleProduct; locale: Locale; teen: boolean }) {
  const content = contentLocale(locale);
  return (
    <aside className="article-product">
      {/* Commercial content for young readers is clearly identified (D-087). */}
      {teen ? <p className="label">{t(content, "article.productsLabel")}</p> : null}
      <div className="article-product__row">
        {product.image ? (
          <ProductPhoto
            image={product.image}
            locale={locale}
            sizes="120px"
            className="article-product__img"
          />
        ) : null}
        <div>
          <Badge id={product.sourcing} locale={content} />
          <p>
            <Link href={href(locale, `/shop/${product.slug}`)}>
              <strong>{product.title}</strong>
            </Link>
            <br />
            <span className="muted">{product.version}</span>
          </p>
          {product.available ? (
            <Price cents={product.priceCents} locale={content} kummiesOnly={product.exchangeOnly} />
          ) : (
            <p className="muted">{t(content, "article.unavailable")}</p>
          )}
          <Link href={href(locale, `/shop/${product.slug}`)}>{t(content, "article.view")}</Link>
        </div>
      </div>
    </aside>
  );
}

/**
 * Long-form article on paper, read with the shared Markdown rules (`@kummie/core`: no HTML).
 * Chingu Desk articles are signed only "Chingu Desk" and carry no date, comments or profile.
 */
export function ArticleView({ article, locale }: { article: Article; locale: Locale }) {
  const teen = article.section === "teen";
  const section = teen ? "teen" : "magazine";
  const content = contentLocale(locale);
  const path = href(content, `/${section}/${article.slug}`);
  const sectionName = teen ? "Chingu Desk" : t(locale, "magazine");
  return (
    <article className="wrap section prose">
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "Article",
              headline: article.title,
              description: article.lead,
              inLanguage: content,
              mainEntityOfPage: absolute(path),
              // Chingu Desk: the editorial voice only, no date (no schedule of the young contributor).
              author: { "@type": "Organization", name: article.byline },
              publisher: { "@type": "Organization", name: "KUMMIE", logo: absolute("/icon.svg") },
              ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
              ...(article.cover ? { image: [article.cover.url] } : {}),
            },
            breadcrumbs([
              { name: "KUMMIE", path: href(locale) },
              { name: sectionName, path: href(locale, `/${section}`) },
              { name: article.title, path },
            ]),
          ],
        }}
      />
      <p className="label">
        <Link href={href(locale, `/${section}`)}>{teen ? "Chingu Desk" : t(locale, "magazine")}</Link>
      </p>
      <ContentLangNote locale={locale} />
      <div lang={content}>
        <h1>{article.title}</h1>
        <p className="lede">{article.lead}</p>
        <p className="muted">
          {article.byline}
          {article.publishedAt
            ? ` · ${new Date(article.publishedAt).toLocaleDateString(INTL_LOCALE[content], {
                timeZone: "Europe/Sofia",
                dateStyle: "long",
              })}`
            : ""}
        </p>
        {article.cover ? (
          <ProductPhoto
            image={article.cover}
            locale={locale}
            sizes={ARTICLE_IMAGE_SIZES}
            eager
            className="article-image"
          />
        ) : null}
        {parseArticle(article.body).map((block, i) => {
          switch (block.t) {
            case "h2":
              return (
                <h2 key={i}>
                  <Inlines content={block.c} />
                </h2>
              );
            case "h3":
              return (
                <h3 key={i}>
                  <Inlines content={block.c} />
                </h3>
              );
            case "p":
              return (
                <p key={i}>
                  <Inlines content={block.c} />
                </p>
              );
            case "quote":
              return (
                <blockquote key={i}>
                  <Inlines content={block.c} />
                </blockquote>
              );
            case "ul":
            case "ol": {
              const items = block.items.map((item, j) => (
                <li key={j}>
                  <Inlines content={item} />
                </li>
              ));
              return block.t === "ul" ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>;
            }
            case "image": {
              const image = article.images[block.id];
              return image ? (
                <figure key={i}>
                  <ProductPhoto
                    image={image}
                    locale={locale}
                    sizes={ARTICLE_IMAGE_SIZES}
                    className="article-image"
                  />
                </figure>
              ) : null;
            }
            case "product": {
              const product = article.products[block.sku];
              return product ? <ProductBlock key={i} product={product} locale={locale} teen={teen} /> : null;
            }
            case "poll":
              return teen ? null : <PollCard key={i} id={block.id} />;
          }
        })}
      </div>
    </article>
  );
}

/** A list of articles (section pages, the home page, "articles about this product"). */
export function ArticleList({ items, locale }: { items: readonly ArticleSummary[]; locale: Locale }) {
  return (
    <div className="list">
      {items.map((article) => (
        <Link
          key={article.id}
          href={href(locale, `/${article.section}/${article.slug}`)}
          className="list-row"
        >
          <strong lang={contentLocale(locale)}>{article.title}</strong>
          <span lang={contentLocale(locale)}>{article.lead}</span>
        </Link>
      ))}
    </div>
  );
}
