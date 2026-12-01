import { colors } from "@kummie/brand";
import { ImageResponse } from "next/og";

// Built once: the brand card used when a page has no photo of its own.
export const dynamic = "force-static";

/**
 * The default share card (1200×630) in the brand style: KUMMIE's own star and name only — no
 * artist photos, logos or album art (CLAUDE.md). Latin text only: the brand's Cyrillic fonts are
 * web fonts the image renderer cannot read.
 */
export function GET() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "80px",
        background: colors.violet,
        color: "#ffffff",
      }}
    >
      <svg width="120" height="120" viewBox="0 0 100 100">
        <polygon points="50,4 61,38 97,38 68,59 79,94 50,73 21,94 32,59 3,38 39,38" fill={colors.spotlight} />
      </svg>
      <div style={{ fontSize: 140, fontWeight: 900, letterSpacing: -4, marginTop: 24 }}>KUMMIE</div>
      <div style={{ fontSize: 48, marginTop: 8 }}>Your K-pop Chingu</div>
    </div>,
    { width: 1200, height: 630 },
  );
}
