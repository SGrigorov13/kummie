"use client";

import { useDemoStore } from "@/lib/demo-store";
import Link from "next/link";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";

/**
 * Consent first: nothing non-essential runs in M0, so the only choice is "essential only".
 * When analytics arrive (M6) they load only after an explicit opt-in added here.
 * It comes with the page; for those who answered already it is hidden before the first paint.
 */
export function CookieBanner() {
  const t = useT();
  const locale = useLocale();
  const { state, hydrated, acceptEssentialCookies } = useDemoStore();
  if (hydrated && state.cookies !== "unknown") return null;
  return (
    <section className="cookie cookie--ink" aria-labelledby="cookie-title">
      <h2 id="cookie-title" className="cookie__title">
        {t("cookieTitle")}
      </h2>
      <p>{t("cookie")}</p>
      <div className="cookie__foot">
        <Link href={href(locale, "/legal/cookies")}>{t("cookieMore")}</Link>
        <button type="button" className="btn" onClick={acceptEssentialCookies}>
          {t("cookieOk")}
        </button>
      </div>
    </section>
  );
}
