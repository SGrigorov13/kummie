import { groups as seedGroups } from "@kummie/core";
import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { catalogue, tryCatalogue } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { alternates } from "@/lib/seo";
import { GroupsView } from "./GroupsView";

type Props = { params: Promise<{ locale: string }> };

// Refreshed every minute (ISR): must be a literal number for Next.js.
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return { title: t(locale, "groups"), alternates: alternates(locale, "/groups") };
}

/** All groups (names and generation); checked groups link to their page (D-012). */
export default async function GroupsPage({ params }: Props) {
  const locale = localeParam((await params).locale);
  const list = await tryCatalogue(() => catalogue.listGroups());
  const groups = list?.items ?? seedGroups.map((g) => ({ ...g, aka: g.aka ?? null }));
  return (
    <div className="wrap section">
      <h1>{t(locale, "groups")}</h1>
      <GroupsView groups={groups} />
    </div>
  );
}
