"use client";

import type { KummiesAccount } from "@kummie/contracts";
import { formatMoney } from "@kummie/core";
import { useEffect, useState } from "react";
import { accountApi } from "@/lib/account";
import { useLocale, useT } from "@/lib/locale";

/** Профил → Моите Kummies (D-075): balance, the next expiry and the history. */
export function KummiesPanel() {
  const t = useT();
  const locale = useLocale();
  const [data, setData] = useState<KummiesAccount | null>(null);

  useEffect(() => {
    accountApi.kummies().then(setData, () => setData(null));
  }, []);

  if (!data) return null;
  const date = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale === "bg" ? "bg-BG" : "en-GB");

  return (
    <section className="panel">
      <h2 className="h3">{t("acct.kummies")}</h2>
      {data.balance > 0 || data.history.length > 0 ? (
        <>
          <p className="lede">
            {t("acct.kummiesBalance", { count: data.balance, amount: formatMoney(data.usableCents, locale) })}
          </p>
          {data.nextExpiry ? (
            <p className="muted">
              {t("acct.kummiesNext", {
                count: data.nextExpiry.count,
                date: date(data.nextExpiry.validUntil),
              })}
            </p>
          ) : null}
          {data.history.length > 0 ? (
            <>
              <h3 className="h3">{t("acct.kummiesHistory")}</h3>
              <ul className="plain">
                {data.history.slice(0, 30).map((h, i) => (
                  <li key={`${h.day}-${h.kind}-${i}`}>
                    {date(h.day)} · {t(`kummies.kind.${h.kind}`)} · {h.amount > 0 ? "+" : ""}
                    {h.amount}
                    {h.orderNumber ? ` · ${h.orderNumber}` : ""}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <p className="muted">{t("acct.kummiesEmpty")}</p>
      )}
    </section>
  );
}
