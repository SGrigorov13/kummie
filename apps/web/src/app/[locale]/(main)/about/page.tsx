import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    title: t(locale, "about"),
    description: t(locale, "about.chingu"),
    alternates: alternates(locale, "/about"),
  };
}

/** "За нас" (D-122): what KUMMIE is, in the fans' own tone. The company's data is on "Контакти". */
export default async function AboutPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section prose">
      <p className="label">{t(locale, "about")}</p>
      <h1>{t(locale, "about.hello")}</h1>
      <p>{t(locale, "about.chingu")}</p>
      <p>{t(locale, "about.here")}</p>
      <p>{t(locale, "about.you")}</p>
      <p className="h3">{t(locale, "about.sign")}</p>
      <p className="muted">{t(locale, "about.portfolio")}</p>
    </div>
  );
}
