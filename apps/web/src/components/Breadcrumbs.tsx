import { t } from "@kummie/i18n";
import type { Locale } from "@kummie/core";
import Link from "next/link";

/** The path to this page; the last step is the page itself and is not a link. */
export function Breadcrumbs({
  items,
  locale,
}: {
  items: readonly { name: string; path: string }[];
  locale: Locale;
}) {
  return (
    <nav className="crumbs" aria-label={t(locale, "crumbs")}>
      <ol>
        {items.map((item, i) => (
          <li key={item.path}>
            {i < items.length - 1 ? (
              <Link href={item.path}>{item.name}</Link>
            ) : (
              <span aria-current="page">{item.name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
