import type { MarginReport as Report } from "@kummie/contracts";
import { formatMoney } from "@kummie/core";
import { useEffect, useState } from "react";
import { api, useAdmin } from "./context";

/**
 * Отчети → Марж (D-074): goods revenue without VAT, landed cost and margin for the month, by
 * product and by order, and the CSV for the ERP.
 */
export function MarginReport({ year, month }: { year: number; month: number }) {
  const { t, locale } = useAdmin();
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    api.marginReport(year, month).then(setReport, () => setReport(null));
  }, [year, month]);
  // A report for another month is still on screen while the new one loads.
  const current = report && report.year === year && report.month === month ? report : null;

  const money = (cents: number) => formatMoney(cents, locale);
  const pct = (p: number | null) =>
    p === null ? "—" : `${p.toLocaleString(locale === "bg" ? "bg-BG" : "en-GB")} %`;

  return (
    <section className="panel stack">
      <h2>{t("admin.margin.title")}</h2>
      <p className="note">{t("admin.margin.lead")}</p>
      {!current ? (
        <p>{t("admin.loading")}</p>
      ) : (
        <>
          <dl className="totals">
            <div>
              <dt>{t("admin.margin.revenue")}</dt>
              <dd>{money(current.totals.revenueCents)}</dd>
            </div>
            <div>
              <dt>{t("admin.margin.cost")}</dt>
              <dd>{money(current.totals.costCents)}</dd>
            </div>
            <div className="totals__grand">
              <dt>{t("admin.margin.margin")}</dt>
              <dd>
                {money(current.totals.marginCents)} · {pct(current.totals.marginPercent)}
              </dd>
            </div>
            <div>
              <dt>{t("admin.margin.shipping")}</dt>
              <dd>{money(current.totals.shippingRevenueCents)}</dd>
            </div>
          </dl>
          {current.totals.linesWithoutCost > 0 ? (
            <p className="note">
              {t("admin.margin.withoutCost", { count: current.totals.linesWithoutCost })}
            </p>
          ) : null}
          {current.byProduct.length > 0 ? (
            <table className="table">
              <thead>
                <tr>
                  <th>{t("admin.editor.sku")}</th>
                  <th>{t("admin.ops.product")}</th>
                  <th>{t("admin.margin.units")}</th>
                  <th>{t("admin.margin.revenue")}</th>
                  <th>{t("admin.margin.cost")}</th>
                  <th>{t("admin.margin.margin")}</th>
                </tr>
              </thead>
              <tbody>
                {current.byProduct.map((p) => (
                  <tr key={p.sku}>
                    <td>{p.sku}</td>
                    <td>{p.title}</td>
                    <td>{p.units}</td>
                    <td>{money(p.revenueCents)}</td>
                    <td>{money(p.costCents)}</td>
                    <td className={p.marginCents < 0 ? "error" : undefined}>
                      {money(p.marginCents)} · {pct(p.marginPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>{t("admin.margin.empty")}</p>
          )}
          {current.byOrder.some((o) => o.marginCents < 0) ? (
            <p className="error">
              {t("admin.margin.lossOrders", {
                orders: current.byOrder
                  .filter((o) => o.marginCents < 0)
                  .map((o) => o.orderNumber)
                  .join(", "),
              })}
            </p>
          ) : null}
        </>
      )}
      <a className="btn btn--secondary" href={api.marginCsvUrl(year, month)}>
        {t("admin.margin.csv")}
      </a>
    </section>
  );
}
