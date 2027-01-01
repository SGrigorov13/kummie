import "@kummie/brand/tokens.css";
import "@kummie/brand/fonts.css";
import "@kummie/brand/brand.css";
import "../globals.css";

import { colors } from "@kummie/brand";
import { t } from "@kummie/i18n";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { CookieBanner } from "@/components/CookieBanner";
import { Footer } from "@/components/Footer";
import { ServiceWorker } from "@/components/ServiceWorker";
import { DemoStoreProvider } from "@/lib/demo-store";
import { cookieBootScript } from "@/lib/cookie-boot";
import { firstFonts } from "@/lib/fonts";
import { isShopHidden } from "@/lib/catalogue-server";
import { CartProvider } from "@/lib/shop";
import { LocaleProvider } from "@/lib/locale";
import { installBootScript } from "@/lib/install-boot";
import { href, localeParam, staticLocales } from "@/lib/paths";
import { promoBootScript } from "@/lib/promo";
import { INDEXING_ALLOWED, OG_LOCALE, SITE_URL } from "@/lib/seo";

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
    // One manifest per language (D-121).
    manifest: href(locale, "/manifest.webmanifest"),
    icons: { icon: "/icon.svg", apple: "/icons/icon-180.png" },
    appleWebApp: { capable: true, title: "KUMMIE", statusBarStyle: "default" },
    // Each page sets its own canonical and language twins (lib/seo.ts); the brand card is the default.
    openGraph: {
      siteName: "KUMMIE",
      type: "website",
      locale: OG_LOCALE[locale],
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
  // The bottom bar reaches the edge of the screen and keeps clear of the system line itself.
  viewportFit: "cover",
};

export default async function LocaleLayout({ children, params }: Props) {
  const locale = localeParam((await params).locale);
  const shopHidden = await isShopHidden();
  for (const font of firstFonts(locale))
    preload(font, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* Essential UI preference only (dismissed promo bar), applied before paint to avoid layout
            shift, and the browser's offer to install, kept for our own button. */}
        <script
          dangerouslySetInnerHTML={{
            __html: [promoBootScript, cookieBootScript, installBootScript].join(";"),
          }}
        />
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
              <ServiceWorker />
            </CartProvider>
          </DemoStoreProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
