import { t, type Locale, type MessageKey } from "@kummie/i18n";
import Link from "next/link";
import { href } from "@/lib/paths";
import { InstallButton } from "./Install";
import { ShopOnly } from "./ShopOnly";

export const LEGAL_PAGES = ["withdrawal", "returns", "guarantee", "privacy", "terms", "complaints"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

/** One column of links; `shop` marks those that exist only while the shop is open (D-103). */
function Column({
  locale,
  title,
  links,
}: {
  locale: Locale;
  title: string;
  links: readonly { path: string; label: MessageKey; shop?: true }[];
}) {
  return (
    <nav aria-label={title}>
      <p className="footer-title">{title}</p>
      <ul className="footer-links">
        {links.map(({ path, label, shop }) => {
          const item = (
            <li key={path}>
              <Link href={href(locale, path)}>{t(locale, label)}</Link>
            </li>
          );
          return shop ? <ShopOnly key={path}>{item}</ShopOnly> : item;
        })}
      </ul>
    </nav>
  );
}

/**
 * Rendered on every page, Teen included: the six legal pages (CLAUDE.md), payment & delivery and
 * cookies. The trader's data is on "Контакти", one click away (document 2, step 2.4).
 */
export function Footer({ locale }: { locale: Locale }) {
  return (
    <footer className="site-footer on-ink">
      <div className="wrap footer-grid">
        <div>
          <p className="footer-word">KUMMIE</p>
          <p>{t(locale, "footerTagline")}</p>
          <InstallButton className="btn btn--secondary btn--small" />
          <p className="footer-note">{t(locale, "rights")}</p>
        </div>
        <ShopOnly>
          <Column
            locale={locale}
            title={t(locale, "shop")}
            links={[
              { path: "/shop", label: "home.allProducts" },
              { path: "/collect", label: "collect" },
              // Ask KUMMIE answers with products and prices.
              { path: "/ask", label: "chingu" },
            ]}
          />
        </ShopOnly>
        <Column
          locale={locale}
          title="KUMMIE"
          links={[
            { path: "/magazine", label: "magazine" },
            { path: "/concerts", label: "concerts" },
            { path: "/groups", label: "groups" },
            { path: "/calendar", label: "calendar" },
            { path: "/club", label: "club" },
            { path: "/about", label: "about" },
            { path: "/contacts", label: "contacts" },
          ]}
        />
        <Column
          locale={locale}
          title={t(locale, "footerLegal")}
          links={[
            ...LEGAL_PAGES.map((page) => ({ path: `/legal/${page}`, label: page })),
            { path: "/legal/delivery", label: "deliveryPage" },
            { path: "/legal/cookies", label: "cookieTitle" },
          ]}
        />
      </div>
    </footer>
  );
}
