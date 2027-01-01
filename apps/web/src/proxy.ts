import { NextResponse, type NextRequest } from "next/server";

const LOCALES = ["bg", "en", "ro"] as const;
const DEFAULT_LOCALE = "bg";

/**
 * Before the launch the whole site sits behind a password (task D4): set SITE_PASSWORD (and
 * optionally SITE_USER, default "kummie") in the web app's `.env` on the server. Without it the
 * site is open. HTTP Basic auth over HTTPS; robots are kept out as well.
 */
function siteLock(request: NextRequest): NextResponse | null {
  const password = process.env.SITE_PASSWORD;
  if (!password) return null;
  const user = process.env.SITE_USER || "kummie";
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const [u, ...rest] = atob(header.slice(6)).split(":");
      if (u === user && rest.join(":") === password) return null;
    } catch {
      // Malformed header: ask again.
    }
  }
  return new NextResponse("KUMMIE is coming soon.", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="KUMMIE", charset="UTF-8"', "x-robots-tag": "noindex" },
  });
}

/**
 * Every page lives under /bg/…, /en/… or /ro/…. Anything else (including "/" and "/dev/typography")
 * is redirected to the Bulgarian default.
 */
export function proxy(request: NextRequest) {
  const locked = siteLock(request);
  if (locked) return locked;
  const { pathname } = request.nextUrl;
  const hasLocale = LOCALES.some((locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`));
  if (hasLocale) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = `/${DEFAULT_LOCALE}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip Next internals, API routes and files with an extension (icons, manifest, fonts).
  matcher: ["/((?!_next/|api/|.*\\..*).*)"],
};
