"use client";

import { LOCALES, type Locale } from "@kummie/i18n";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useCart, useShopHidden } from "@/lib/shop";
import { useLocale, useT } from "@/lib/locale";
import { href, switchLocale } from "@/lib/paths";

export function SearchForm() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const shopHidden = useShopHidden();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    router.push(href(locale, q ? `/shop?q=${encodeURIComponent(q)}` : "/shop"));
  }

  // The search looks through the shop only, so it goes with it (D-103).
  if (shopHidden) return null;

  return (
    <form className="search" role="search" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="site-search">
        {t("search")}
      </label>
      <input
        id="site-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPh")}
        autoComplete="off"
      />
      <button type="submit" className="search__submit">
        {t("searchSubmit")}
      </button>
    </form>
  );
}

/** Each language in its own words, for screen readers. */
export const LANGUAGE_NAMES: Record<Locale, string> = { bg: "Български", en: "English", ro: "Română" };

export function HeaderTools() {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const { count: cartCount, shopHidden } = useCart();
  return (
    <div className="header-tools">
      <ul className="langs" aria-label={t("lang")}>
        {LOCALES.map((code) => (
          <li key={code}>
            <Link
              href={switchLocale(pathname, code)}
              hrefLang={code}
              lang={code}
              className="header-link"
              aria-label={LANGUAGE_NAMES[code]}
              aria-current={code === locale ? "true" : undefined}
            >
              {code.toUpperCase()}
            </Link>
          </li>
        ))}
      </ul>
      <Link href={href(locale, "/account")} className="header-link">
        {t("account")}
      </Link>
      {shopHidden ? null : (
        <Link
          href={href(locale, "/cart")}
          className="header-link cart-link"
          aria-label={t("cartCount", { count: cartCount })}
        >
          {t("cart")}
          <span className="cart-link__count" aria-hidden="true">
            {cartCount}
          </span>
        </Link>
      )}
    </div>
  );
}

/** "Концерти" joins between Magazine and Groups with its own section (D-104, task D14). */
const NAV = ["shop", "collect", "magazine", "groups", "teen", "club"] as const;
/** Built from products, so they leave the menu while the shop is hidden (D-103). */
const SHOP_NAV: readonly string[] = ["shop", "collect"];

export function MainNav() {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const shopHidden = useShopHidden();
  const items = shopHidden ? NAV.filter((item) => !SHOP_NAV.includes(item)) : NAV;
  return (
    <nav className="main-nav" aria-label={t("mainNav")}>
      <ul>
        {items.map((item) => {
          const target = href(locale, `/${item}`);
          const active = pathname === target || pathname.startsWith(`${target}/`);
          return (
            <li key={item}>
              <Link href={target} aria-current={active ? "page" : undefined}>
                {t(item)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
