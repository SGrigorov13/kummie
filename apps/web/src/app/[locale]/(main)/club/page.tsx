import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { localeParam } from "@/lib/paths";
import { ShopOnly } from "@/components/ShopOnly";
import { ClubView } from "./ClubView";
import { alternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "club"), alternates: alternates(locale, "/club") };
}

export default async function ClubPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section">
      <h1>{t(locale, "club")}</h1>
      <p>
        <ShopOnly fallback={t(locale, "clubLeadNoShop")}>{t(locale, "clubLead")}</ShopOnly>
      </p>
      <ClubView />
      <h2>{t(locale, "tombola")}</h2>
      <p>{t(locale, "tombolaBody")}</p>
    </div>
  );
}
