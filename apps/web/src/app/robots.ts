import { LOCALES } from "@kummie/core";
import type { MetadataRoute } from "next";
import { INDEXING_ALLOWED, SITE_URL } from "@/lib/seo";

/** Private pages: accounts, cart, checkout, orders, sign-in and links sent by e-mail. */
const PRIVATE = [
  "account",
  "cart",
  "checkout",
  "orders",
  "signin",
  "signup",
  "forgot",
  "reset",
  "verify",
  "dev",
  "club/drop",
  "tombola/parent",
];

/**
 * robots.txt (M4 part 3). Until NEXT_PUBLIC_ALLOW_INDEXING=true (set only on the live shop) every
 * crawler is kept out, so a test copy is never indexed.
 */
export default function robots(): MetadataRoute.Robots {
  if (!INDEXING_ALLOWED) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: LOCALES.flatMap((locale) => PRIVATE.map((path) => `/${locale}/${path}`)),
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
