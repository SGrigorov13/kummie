import type { AdminReferrerList } from "@kummie/contracts";
import { useEffect, useState } from "react";
import { api, useAdmin } from "./context";

/** Admin → Покани (D-078): who brings friends; a code can be stopped if it is abused. */
export function Referrals() {
  const { t } = useAdmin();
  const [data, setData] = useState<AdminReferrerList | null>(null);

  useEffect(() => {
    api.referrers().then(setData);
  }, []);

  if (!data) return <p>{t("admin.loading")}</p>;
  return (
    <section className="stack">
      <p className="note">{t("admin.referrals.lead")}</p>
      {data.items.length === 0 ? <p>{t("admin.referrals.empty")}</p> : null}
      <table className="table">
        <thead>
          <tr>
            <th>{t("admin.referrals.customer")}</th>
            <th>{t("admin.referrals.code")}</th>
            <th>{t("admin.referrals.invited")}</th>
            <th>{t("admin.referrals.rewarded")}</th>
            <th>{t("admin.referrals.last30")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.items.map((r) => (
            <tr key={r.customerId}>
              <td>
                {r.name} ({r.email})
              </td>
              <td>{r.code}</td>
              <td>{r.invited}</td>
              <td>{r.rewarded}</td>
              <td>{r.rewardedLast30}</td>
              <td>
                <button
                  type="button"
                  className="btn btn--secondary btn--small"
                  onClick={() => api.setReferralActive(r.customerId, !r.active).then(setData)}
                >
                  {r.active ? t("admin.referrals.stop") : t("admin.referrals.start")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
