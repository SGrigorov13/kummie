import { permanentRedirect } from "next/navigation";
import { href, localeParam } from "@/lib/paths";

/** The trader's data moved to "За нас" (D17); old links keep working. */
export default async function TraderPage({ params }: { params: Promise<{ locale: string }> }) {
  permanentRedirect(href(localeParam((await params).locale), "/about"));
}
