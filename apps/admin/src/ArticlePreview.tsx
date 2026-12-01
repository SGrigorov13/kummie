import type { AdminArticle } from "@kummie/contracts";
import { formatMoney, parseArticle, type Inline } from "@kummie/core";
import type { ReactNode } from "react";

function Inlines({ content }: { content: readonly Inline[] }): ReactNode {
  return content.map((node, i) => {
    if (node.t === "text") return <span key={i}>{node.v}</span>;
    if (node.t === "strong")
      return (
        <strong key={i}>
          <Inlines content={node.c} />
        </strong>
      );
    if (node.t === "em")
      return (
        <em key={i}>
          <Inlines content={node.c} />
        </em>
      );
    return (
      <a key={i} href={node.href} target="_blank" rel="noreferrer">
        <Inlines content={node.c} />
      </a>
    );
  });
}

/**
 * Preview of an article body in the admin, read with the same rules as the site (`@kummie/core`).
 * Images and products come from the last saved version.
 */
export function ArticlePreview({
  article,
  body,
  locale,
  productsLabel,
}: {
  article: AdminArticle;
  body: string;
  locale: "bg" | "en";
  productsLabel: string;
}) {
  return (
    <div className="preview">
      {parseArticle(body).map((block, i) => {
        switch (block.t) {
          case "h2":
            return (
              <h2 key={i}>
                <Inlines content={block.c} />
              </h2>
            );
          case "h3":
            return (
              <h3 key={i}>
                <Inlines content={block.c} />
              </h3>
            );
          case "p":
            return (
              <p key={i}>
                <Inlines content={block.c} />
              </p>
            );
          case "quote":
            return (
              <blockquote key={i}>
                <Inlines content={block.c} />
              </blockquote>
            );
          case "ul":
          case "ol": {
            const items = block.items.map((item, j) => (
              <li key={j}>
                <Inlines content={item} />
              </li>
            ));
            return block.t === "ul" ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>;
          }
          case "image": {
            const image = article.images.find((img) => img.id === block.id);
            return image ? (
              <figure key={i}>
                <img src={image.url} alt={block.alt} width={image.width} height={image.height} />
                <figcaption className="note">{block.alt || "—"}</figcaption>
              </figure>
            ) : (
              <p key={i} className="error">
                image:{block.id}
              </p>
            );
          }
          case "product": {
            const product = article.products[block.sku];
            return (
              <div key={i} className="panel">
                {article.section === "teen" ? <p className="note">{productsLabel}</p> : null}
                {product ? (
                  <p>
                    <strong>{product.title}</strong> ({product.version}) —{" "}
                    {formatMoney(product.priceCents, locale)}
                  </p>
                ) : (
                  <p className="error">{block.sku}</p>
                )}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
