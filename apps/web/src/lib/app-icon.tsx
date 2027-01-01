import { colors, equaliser } from "@kummie/brand";
import { ImageResponse } from "next/og";

/**
 * KUMMIE's own star and equaliser on violet, as PNG (D-121). Full-bleed: phones cut the corners.
 * Everything stays inside the middle 80%, the safe zone of maskable icons.
 */
export function appIcon(size: number): ImageResponse {
  const bars = equaliser.compactBars.map((ratio, i) => {
    const h = 18 * ratio;
    return `<rect x="${36 + i * 8}" y="${81 - h}" width="5" height="${h}" rx="2.5" fill="${colors.glow}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(25 14) scale(.5) rotate(-8 50 50)"><path fill="${colors.pink}" d="M50 0 L61 35 L98 35 L68 57 L79 91 L50 70 L21 91 L32 57 L2 35 L39 35 Z"/></g>${bars.join("")}</svg>`;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: colors.violet }}>
      {/* oxlint-disable-next-line nextjs/no-img-element */}
      <img alt="" width={size} height={size} src={`data:image/svg+xml;base64,${btoa(svg)}`} />
    </div>,
    { width: size, height: size },
  );
}
