import { t, type MessageKey } from "@kummie/i18n";
import type { Metadata } from "next";
import { localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Everything the site keeps in the browser. All of it is essential; add a row when that changes (D8). */
const ROWS: { name: string; purpose: MessageKey; keeps: MessageKey }[] = [
  { name: "kummie_session", purpose: "cookies.session", keeps: "cookies.days30" },
  { name: "kummie_cart", purpose: "cookies.cart", keeps: "cookies.days60" },
  { name: "kummie-local-v3", purpose: "cookies.lists", keeps: "cookies.untilCleared" },
  { name: "kummie-promo-dismissed", purpose: "cookies.promo", keeps: "cookies.untilCleared" },
  { name: "kummie-install", purpose: "cookies.install", keeps: "cookies.untilCleared" },
  { name: "kummie-searches", purpose: "cookies.searches", keeps: "cookies.untilCleared" },
  { name: "kummie-pages, kummie-assets", purpose: "cookies.offline", keeps: "cookies.untilCleared" },
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "cookieTitle"), alternates: alternates(locale, "/legal/cookies") };
}

export default async function CookiesPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section prose">
      <h1>{t(locale, "cookieTitle")}</h1>
      <p>{t(locale, "cookies.lead")}</p>
      <dl className="facts">
        {ROWS.map((row) => (
          <div key={row.name}>
            <dt>
              <code>{row.name}</code>
            </dt>
            <dd>
              {t(locale, row.purpose)} {t(locale, row.keeps)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
