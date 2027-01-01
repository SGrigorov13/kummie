import { contentLocale } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleList } from "@/components/ArticleView";
import { ComebackList } from "@/components/ComebackList";
import { ConcertRows } from "@/components/ConcertRow";
import { ContentLangNote, LangTag } from "@/components/StaffText";
import { ProductCard } from "@/components/ProductCard";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { JsonLd } from "@/components/JsonLd";
import { href, localeParam } from "@/lib/paths";
import { alternates, breadcrumbs, shareCard } from "@/lib/seo";
import { FollowButton } from "../GroupsView";

type Props = { params: Promise<{ locale: string; id: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

const ID = /^[a-z0-9-]{1,80}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, id } = await params;
  const locale = localeParam(raw);
  if (!ID.test(id)) return {};
  const group = await tryCatalogue(() => catalogue.getGroupPage(id, contentLocale(locale)));
  if (!group) return {};
  return {
    title: group.name,
    description: group.description || undefined,
    alternates: alternates(locale, `/groups/${id}`),
    ...shareCard({
      locale,
      title: group.name,
      description: group.description || undefined,
      path: `/groups/${id}`,
    }),
  };
}

/**
 * A group page (M4 part 2): facts as text and official links only — no photos, logos or artwork
 * (CLAUDE.md) — the next comebacks with their sources, our products and articles. Public only
 * after the editorial check (D-012).
 */
export default async function GroupPage({ params }: Props) {
  const { locale: raw, id } = await params;
  const locale = localeParam(raw);
  if (!ID.test(id)) notFound();
  const [group, products] = await Promise.all([
    tryCatalogue(() => catalogue.getGroupPage(id, contentLocale(locale))),
    tryCatalogue(() => catalogue.listProducts({ group: id, pageSize: 8 })),
  ]);
  if (!group) return <p className="wrap section notice">{t(locale, "shop.offline")}</p>;

  const facts: [string, string][] = [
    [t(locale, "group.generation"), String(group.generation)],
    [t(locale, "group.agency"), group.agency],
    [t(locale, "group.debut"), group.debutDate ? group.debutDate.split("-").toReversed().join(".") : ""],
    [t(locale, "group.fandom"), group.fandom],
    [t(locale, "group.colors"), group.colors],
    [t(locale, "group.lightstick"), group.lightstick],
  ];

  return (
    <div className="wrap section">
      <JsonLd
        data={breadcrumbs([
          { name: "KUMMIE", path: href(locale) },
          { name: t(locale, "groups"), path: href(locale, "/groups") },
          { name: group.name, path: href(locale, `/groups/${group.id}`) },
        ])}
      />
      <h1>{group.name}</h1>
      {group.aka ? <p className="muted">{group.aka}</p> : null}
      <FollowButton groupId={group.id} />
      {group.description ? (
        <p className="lede">
          <span lang={contentLocale(locale)}>{group.description}</span>
          {contentLocale(locale) === locale ? null : (
            <>
              {" "}
              <LangTag locale={locale} />
            </>
          )}
        </p>
      ) : null}
      <dl className="facts">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        {group.members.length > 0 ? (
          <div>
            <dt>{t(locale, "group.members")}</dt>
            <dd>{group.members.join(" · ")}</dd>
          </div>
        ) : null}
      </dl>
      {group.links.length > 0 ? (
        <>
          <h2 className="h3">{t(locale, "group.links")}</h2>
          <ul className="plain">
            {group.links.map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noopener noreferrer nofollow">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="muted">{t(locale, "group.note")}</p>

      <h2>{t(locale, "group.comebacks")}</h2>
      <ComebackList items={group.comebacks} locale={locale} showGroup={false} />

      {group.concerts.length > 0 ? (
        <>
          <h2>{t(locale, "group.concerts")}</h2>
          <ConcertRows items={group.concerts} locale={locale} />
        </>
      ) : null}

      {products && products.items.length > 0 ? (
        <>
          <h2>{t(locale, "group.products")}</h2>
          <div className="grid">
            {products.items.map((product) => (
              <ProductCard key={product.slug} product={product} locale={locale} />
            ))}
          </div>
        </>
      ) : null}

      {group.articles.length > 0 ? (
        <>
          <h2>{t(locale, "group.articles")}</h2>
          <ContentLangNote locale={locale} />
          <ArticleList items={group.articles} locale={locale} />
        </>
      ) : null}
    </div>
  );
}
