"use client";

import { LogoLockup } from "@kummie/brand/react";
import { categoryById, tabBarHiddenOn } from "@kummie/core";
import { LOCALES, type MessageKey } from "@kummie/i18n";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type KeyboardEvent } from "react";
import { useLocale, useT } from "@/lib/locale";
import { href, switchLocale } from "@/lib/paths";
import { shopApi, useCart, useShopHidden } from "@/lib/shop";
import { LANGUAGE_NAMES } from "./HeaderClient";
import { CloseIcon, LineIcon, type LineIconName } from "./Icons";
import { ReferLink } from "./ReferLink";
import { SearchSheet } from "./SearchSheet";
import { Sheet } from "./Sheet";

/** Open only on the page where it was opened: going anywhere, "Back" included, closes it. */
function useSheet() {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  return {
    open: openOn === pathname,
    show: () => setOpenOn(pathname),
    hide: () => setOpenOn(null),
  };
}

/** "BG ▾": the three languages. */
function LanguageMenu() {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (ref.current) ref.current.open = false;
  };
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !ref.current?.open) return;
    close();
    ref.current.querySelector("summary")?.focus();
  }
  return (
    <details
      ref={ref}
      className="lang-menu"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <summary aria-label={`${t("lang")}: ${LANGUAGE_NAMES[locale]}`}>
        {locale.toUpperCase()}
        <LineIcon name="down" size={16} />
      </summary>
      <ul>
        {LOCALES.map((code) => (
          <li key={code}>
            <Link
              href={switchLocale(pathname, code)}
              hrefLang={code}
              lang={code}
              aria-current={code === locale ? "true" : undefined}
              onClick={close}
            >
              {LANGUAGE_NAMES[code]}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The phone's header (up to 767 px): one row that stays on top. On Teen without search and cart. */
export function PhoneHeader({ teen = false }: { teen?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { count, shopHidden } = useCart();
  const search = useSheet();
  const shop = !teen && !shopHidden;
  return (
    // In the installed app inner pages show "‹ Назад" instead of the logo (CSS, display-mode).
    <div className={pathname === href(locale) ? "phone-header" : "phone-header phone-header--inner"}>
      <Link href={href(locale)} className="phone-header__logo" aria-label={t("homeLink")}>
        <LogoLockup size={22} tagline={false} />
        {teen ? <span className="phone-header__teen">TEEN</span> : null}
      </Link>
      <button
        type="button"
        className="phone-header__back"
        onClick={() => (window.history.length > 1 ? router.back() : router.push(href(locale)))}
      >
        <LineIcon name="back" />
        {t("back")}
      </button>
      {shop ? (
        <button type="button" className="icon-btn" aria-label={t("search")} onClick={search.show}>
          <LineIcon name="search" />
        </button>
      ) : null}
      <LanguageMenu />
      {shop ? (
        <Link href={href(locale, "/cart")} className="icon-btn" aria-label={t("cartCount", { count })}>
          <LineIcon name="cart" />
          {count > 0 ? (
            <span className="cart-link__count" aria-hidden="true">
              {count}
            </span>
          ) : null}
        </Link>
      ) : null}
      {shop ? <SearchSheet open={search.open} onClose={search.hide} /> : null}
    </div>
  );
}

type Tab = { path: string; label: MessageKey; icon: LineIconName };
const HOME: Tab = { path: "", label: "tab.home", icon: "home" };
const ACCOUNT: Tab = { path: "/account", label: "account", icon: "account" };
const TABS: readonly Tab[] = [
  HOME,
  { path: "/shop", label: "shop", icon: "shop" },
  { path: "/collect", label: "collect", icon: "collect" },
  ACCOUNT,
];
/** While the shop is hidden (D-103) the magazine and the groups take the two places. */
const TABS_NO_SHOP: readonly Tab[] = [
  HOME,
  { path: "/magazine", label: "magazine", icon: "magazine" },
  { path: "/groups", label: "groups", icon: "groups" },
  ACCOUNT,
];
/** Teen: no profile, no cart. "Наръчници" joins when the articles have such a section. */
const TEEN_TABS: readonly Tab[] = [HOME, { path: "/teen", label: "teen.articles", icon: "magazine" }];

/** The bar at the bottom of the phone. */
export function TabBar({ teen = false }: { teen?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const shopHidden = useShopHidden();
  const menu = useSheet();
  if (!teen && tabBarHiddenOn(pathname)) return null;
  const tabs = teen ? TEEN_TABS : shopHidden ? TABS_NO_SHOP : TABS;
  return (
    <>
      <nav className="tabbar" aria-label={t("tab.nav")}>
        {tabs.map(({ path, label, icon }) => {
          const target = href(locale, path);
          const active = pathname === target || (path !== "" && pathname.startsWith(`${target}/`));
          return (
            <Link key={path} href={target} aria-current={active ? "page" : undefined}>
              <LineIcon name={icon} />
              {t(label)}
            </Link>
          );
        })}
        {teen ? null : (
          <button type="button" aria-haspopup="dialog" aria-expanded={menu.open} onClick={menu.show}>
            <LineIcon name="menu" />
            {t("tab.menu")}
          </button>
        )}
      </nav>
      {teen ? null : <MenuSheet open={menu.open} onClose={menu.hide} />}
    </>
  );
}

function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const { cart, setCart, shopHidden } = useCart();
  const link = (path: string, label: string) => (
    <li key={path}>
      <Link href={href(locale, path)} aria-current={pathname === href(locale, path) ? "page" : undefined}>
        {label}
      </Link>
    </li>
  );
  return (
    <Sheet open={open} onClose={onClose} label={t("tab.menu")} className="sheet--menu">
      <div className="sheet__head">
        <h2 className="h3">{t("tab.menu")}</h2>
        <button type="button" className="icon-btn" aria-label={t("close")} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <nav aria-label={t("mainNav")}>
        <ul className="sheet__links sheet__links--large">
          {shopHidden ? null : (
            <>
              {link("/shop", t("shop"))}
              {link("/collect", t("collect"))}
            </>
          )}
          {link("/magazine", t("magazine"))}
          {/* The category of concert merch until the concerts section exists (D14). */}
          {shopHidden ? null : link("/shop?cat=concert-tour", categoryById("concert-tour")[locale])}
          {link("/groups", t("groups"))}
          {link("/calendar", t("calendar"))}
          {link("/club", "KUMMIE Club")}
          {link("/teen", "Teen")}
        </ul>
        <ul className="sheet__links sheet__links--two">
          {link("/account#orders", t("order.myOrders"))}
          {shopHidden ? null : link("/collect#wishlist", t("wishlist"))}
          <li>
            <ReferLink className="">{t("referral.title")}</ReferLink>
          </li>
          {link("/legal/delivery", t("deliveryPage"))}
          {link("/legal/complaints", t("menu.help"))}
          {link("/about", t("about"))}
          {link("/contacts", t("contacts"))}
        </ul>
      </nav>
      {cart && !shopHidden ? (
        <div className="field">
          <label htmlFor="menu-country">{t("menu.shipTo")}</label>
          <select
            id="menu-country"
            value={cart.country}
            onChange={(event) =>
              shopApi.setCountry(event.target.value as typeof cart.country).then(setCart, () => undefined)
            }
          >
            {cart.markets.map((country) => (
              <option key={country} value={country}>
                {t(`country.${country}`)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <p className="label">{t("lang")}</p>
      <ul className="sheet__langs">
        {LOCALES.map((code) => (
          <li key={code}>
            <Link
              href={switchLocale(pathname, code)}
              hrefLang={code}
              lang={code}
              className="chip"
              aria-current={code === locale ? "true" : undefined}
            >
              {LANGUAGE_NAMES[code]}
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
