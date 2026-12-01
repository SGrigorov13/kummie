import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { localeParam } from "@/lib/paths";
import { TombolaView } from "./TombolaView";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: t(locale, "tombola.title"),
    description: t(locale, "tombola.lead"),
    alternates: alternates(locale, "/club/tombola"),
  };
}

/** The quarterly Club tombola (D-080): current tombola, entry and published results. */
export default async function Page({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section">
      <h1>{t(locale, "tombola.title")}</h1>
      <p className="lede">{t(locale, "tombola.lead")}</p>
      <TombolaView />
    </div>
  );
}
