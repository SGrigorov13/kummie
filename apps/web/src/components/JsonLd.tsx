import { jsonLd } from "@/lib/seo";

/** Structured data for search engines (schema.org JSON-LD); text only, nothing that runs. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // The content is JSON with "<" escaped (see jsonLd), so it cannot break out of the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data) }} />;
}
