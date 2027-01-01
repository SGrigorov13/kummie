"use client";

import Link from "next/link";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { useShopHidden } from "@/lib/shop";

/** The branded 404: a way on to the shop, or to the Magazine while the shop is hidden (D-103). */
export function NotFoundView() {
  const t = useT();
  const locale = useLocale();
  const shopHidden = useShopHidden();
  return (
    <div className="wrap section">
      <h1>404</h1>
      <p>{t("notFound")}</p>
      <Link className="btn" href={href(locale, shopHidden ? "/magazine" : "/shop")}>
        {t(shopHidden ? "magazine" : "heroCta")}
      </Link>
    </div>
  );
}
