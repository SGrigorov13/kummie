import { colors } from "@kummie/brand";
import { t } from "@kummie/i18n";
import type { MetadataRoute } from "next";
import { href, localeParam, staticLocales } from "@/lib/paths";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return staticLocales();
}

const ICONS = [192, 512].flatMap((size) =>
  (["any", "maskable"] as const).map((purpose) => ({
    src: `/icons/icon-${size}.png`,
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose,
  })),
);

/** One manifest per language: the icon opens the site in the language it was added from (D-121). */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const locale = localeParam((await params).locale);
  const manifest: MetadataRoute.Manifest = {
    // The same app in every language, so a phone never gets two.
    id: "/",
    name: "KUMMIE — Your K-pop Chingu",
    short_name: "KUMMIE",
    description: t(locale, "heroBody"),
    start_url: href(locale),
    scope: "/",
    display: "standalone",
    background_color: colors.violet,
    theme_color: colors.violet,
    lang: locale,
    icons: ICONS,
  };
  return Response.json(manifest, { headers: { "content-type": "application/manifest+json" } });
}
