import { contentLocale, type ContentLocale, type Locale } from "@kummie/core";
import type { Metadata } from "next";
import { href } from "@/lib/paths";

/**
 * SEO helpers (M4 part 3). The public address of the shop comes from NEXT_PUBLIC_SITE_URL
 * (https://kummie.eu in production); search engines are allowed only when
 * NEXT_PUBLIC_ALLOW_INDEXING=true, so a test copy of the site is never indexed by mistake.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const INDEXING_ALLOWED = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export const absolute = (path: string) => (path.startsWith("http") ? path : `${SITE_URL}${path}`);

/** The same page in the three languages (D-115): canonical, hreflang and x-default (BG). */
export function alternates(locale: Locale, path: string): Metadata["alternates"] {
  return {
    canonical: href(locale, path),
    languages: {
      bg: href("bg", path),
      en: href("en", path),
      ro: href("ro", path),
      "x-default": href("bg", path),
    },
  };
}

/**
 * Magazine, Chingu Desk and quizzes: written in Bulgarian and English only (D-115). Their /ro/ pages
 * show the English text, so they point search engines to the English page instead of repeating it.
 */
export function contentAlternates(
  locale: Locale,
  paths: Record<ContentLocale, string> | string,
): Metadata["alternates"] {
  const p = typeof paths === "string" ? { bg: paths, en: paths } : paths;
  const content = contentLocale(locale);
  return {
    canonical: href(content, p[content]),
    languages: { bg: href("bg", p.bg), en: href("en", p.en), "x-default": href("bg", p.bg) },
  };
}

export const OG_LOCALE: Record<Locale, string> = { bg: "bg_BG", en: "en_GB", ro: "ro_RO" };

/** Open Graph and the social card for a page; without an own image the brand card is used. */
export function shareCard(input: {
  locale: Locale;
  title: string;
  description?: string | undefined;
  path: string;
  image?: { url: string; width: number; height: number; alt: string } | null | undefined;
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  const image = input.image ?? {
    url: "/share.png",
    width: 1200,
    height: 630,
    alt: "KUMMIE — Your K-pop Chingu",
  };
  return {
    openGraph: {
      siteName: "KUMMIE",
      type: input.type ?? "website",
      locale: OG_LOCALE[input.locale],
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      url: href(input.locale, input.path),
      images: [{ ...image, url: absolute(image.url) }],
    },
    twitter: { card: "summary_large_image" },
  };
}

/** JSON-LD for one page; `<` is escaped so text from the catalogue cannot close the script. */
export function jsonLd(data: Record<string, unknown>): string {
  return JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
}

export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absolute(item.path),
    })),
  };
}
