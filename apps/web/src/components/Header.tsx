import { LogoLockup } from "@kummie/brand/react";
import { t, type Locale } from "@kummie/i18n";
import Link from "next/link";
import { href } from "@/lib/paths";
import { HeaderTools, MainNav, SearchForm } from "./HeaderClient";
import { PhoneHeader } from "./Phone";

/**
 * Violet header: logo, always-visible search, languages, account and cart, and the section menu.
 * On a phone it is one row (MSG-011): the sections move to the bottom bar.
 */
export function Header({ locale, teen = false }: { locale: Locale; teen?: boolean }) {
  return (
    <header className="site-header on-violet">
      <PhoneHeader teen={teen} />
      <div className="wrap header-row">
        <Link href={href(locale)} className="logo-link" aria-label={t(locale, "homeLink")}>
          <LogoLockup size={26} />
        </Link>
        <SearchForm />
        <HeaderTools />
      </div>
      <div className="wrap header-nav">
        <MainNav />
      </div>
    </header>
  );
}
