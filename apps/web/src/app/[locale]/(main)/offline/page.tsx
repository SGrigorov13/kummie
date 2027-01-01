import { Star } from "@kummie/brand/react";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { LineIcon } from "@/components/Icons";
import { localeParam } from "@/lib/paths";
import { OfflineView } from "./OfflineView";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "offline.title"), robots: { index: false } };
}

/** Shown by the service worker instead of the browser's own error (D-121). */
export default async function OfflinePage({ params }: Props) {
  const locale = localeParam((await params).locale);
  return (
    <div className="wrap section narrow offline">
      <div className="offline__star">
        <Star size={112} />
        <LineIcon name="offline" size={40} />
      </div>
      <h1>{t(locale, "offline.title")}</h1>
      <p>{t(locale, "offline.lead")}</p>
      <OfflineView />
    </div>
  );
}
