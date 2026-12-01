import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { localeParam } from "@/lib/paths";
import { ParentConsentView } from "./ParentConsentView";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: t(localeParam((await params).locale), "tombolaParent.title"), robots: { index: false } };
}

/** Opened by a parent from the e-mail link (the token is in the #fragment, never sent to servers). */
export default async function Page({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section narrow">
      <h1>{t(locale, "tombolaParent.title")}</h1>
      <ParentConsentView />
    </div>
  );
}
