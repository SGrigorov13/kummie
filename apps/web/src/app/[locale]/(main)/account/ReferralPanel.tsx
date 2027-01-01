"use client";

import type { ReferralInfo } from "@kummie/contracts";
import { formatMoney } from "@kummie/core";
import { useEffect, useState } from "react";
import { accountApi } from "@/lib/account";
import { useLocale, useT } from "@/lib/locale";

/**
 * Профил → Доведи приятел (D-075, D-078): the personal link and QR code. Plain words, no pressure,
 * no counters that push (Teen rules apply to every age here).
 */
export function ReferralPanel() {
  const t = useT();
  const locale = useLocale();
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    accountApi.referral().then(setInfo, () => setInfo(null));
  }, []);

  const shown = Boolean(info?.eligible && info.link && info.qrSvg);
  // Arriving from "Доведи приятел" (#referral): the panel appears only after its data is here.
  useEffect(() => {
    if (shown && window.location.hash === "#referral") document.getElementById("referral")?.scrollIntoView();
  }, [shown]);

  if (!info?.eligible || !info.link || !info.qrSvg) return null;
  const link = info.link;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="panel" id="referral">
      <h2 className="h3">{t("referral.title")}</h2>
      {info.active ? (
        <>
          <p>
            {t("referral.lead", {
              from: formatMoney(info.reward.orderFromCents, locale),
              first: info.reward.firstKummies,
              step: info.reward.stepKummies,
              stepAmount: formatMoney(info.reward.stepCents, locale),
            })}
          </p>
          <div className="row">
            <input aria-label={t("referral.link")} readOnly value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn--secondary btn--small" onClick={copy}>
              {copied ? t("referral.copied") : t("referral.copy")}
            </button>
          </div>
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(info.qrSvg)}`}
            alt={t("referral.qrAlt")}
            width={160}
            height={160}
          />
          <p className="muted">{t("referral.code", { code: info.code ?? "" })}</p>
          <p className="muted">{t("referral.counts", { invited: info.invited, rewarded: info.rewarded })}</p>
        </>
      ) : (
        <p className="muted">{t("referral.stopped")}</p>
      )}
    </section>
  );
}
