import "@kummie/brand/tokens.css";
import "@kummie/brand/fonts.css";
import "@kummie/brand/brand.css";
import "../globals.css";

import { colors } from "@kummie/brand";
import { t } from "@kummie/i18n";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { CookieBanner } from "@/components/CookieBanner";
import { Footer } from "@/components/Footer";
import { DemoStoreProvider } from "@/lib/demo-store";
import { isShopHidden } from "@/lib/catalogue-server";
import { CartProvider } from "@/lib/shop";
import { LocaleProvider } from "@/lib/locale";
import { localeParam, staticLocales } from "@/lib/paths";
import { promoBootScript } from "@/lib/promo";
import { INDEXING_ALLOWED, SITE_URL } from "@/lib/seo";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return staticLocales();
}

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const locale = localeParam((await params).locale);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: "KUMMIE — Your K-pop Chingu", template: "%s · KUMMIE" },
    description: t(locale, "heroBody"),
    // Each page sets its own canonical and language twins (lib/seo.ts); the brand card is the default.
    openGraph: {
      siteName: "KUMMIE",
      type: "website",
      locale: locale === "bg" ? "bg_BG" : "en_GB",
      images: [{ url: "/share.png", width: 1200, height: 630, alt: "KUMMIE — Your K-pop Chingu" }],
    },
    twitter: { card: "summary_large_image" },
    // A test copy of the shop is never indexed (NEXT_PUBLIC_ALLOW_INDEXING, M4 part 3).
    ...(INDEXING_ALLOWED ? {} : { robots: { index: false, follow: false } }),
  };
}

export const viewport: Viewport = {
  themeColor: colors.violet,
  width: "device-width",
  initialScale: 1,
};

export default async function LocaleLayout({ children, params }: Props) {
  const locale = localeParam((await params).locale);
  const shopHidden = await isShopHidden();
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* Essential UI preference only (dismissed promo bar), applied before paint to avoid layout shift. */}
        <script dangerouslySetInnerHTML={{ __html: promoBootScript }} />
      </head>
      <body>
        <LocaleProvider locale={locale}>
          <DemoStoreProvider>
            <CartProvider shopHidden={shopHidden}>
              <a className="skip-link" href="#main">
                {t(locale, "skipToContent")}
              </a>
              {children}
              <Footer locale={locale} />
              <CookieBanner />
            </CartProvider>
          </DemoStoreProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
