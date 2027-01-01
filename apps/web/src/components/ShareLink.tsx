"use client";

import { useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/locale";

const never = () => () => {};

/** The phone's own "Сподели" menu; "Копирай линка" where the browser has none. */
export function ShareLink({ url, title }: { url: string; title: string }) {
  const t = useT();
  const canShare = useSyncExternalStore(
    never,
    () => typeof navigator.share === "function",
    () => false,
  );
  const [copied, setCopied] = useState(false);

  async function share() {
    const link = new URL(url, window.location.origin).href;
    try {
      if (canShare) await navigator.share({ title, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // Closed without choosing, or not allowed by the browser.
    }
  }

  return (
    <button type="button" className="btn btn--secondary btn--small" onClick={share}>
      {canShare ? t("share") : copied ? t("referral.copied") : t("share.copy")}
    </button>
  );
}
