import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isShopHidden } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { ClubDropPage } from "./ClubDropPage";

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: t(localeParam((await params).locale), "admin.clubDrops"), robots: { index: false } };
}

/** Behind the secret link sent to members (D-080): filled client-side, never indexed. */
export default async function Page({ params }: Props) {
  if (await isShopHidden()) notFound();
  const { token } = await params;
  return <ClubDropPage token={token} />;
}
