import { DeliveryFilter, type AdminDelivery } from "@kummie/contracts";
import { useEffect, useState } from "react";
import { api, useAdmin } from "./context";

/** Admin → Доставки (D-131): where every parcel is, which are late, and "Провери сега". */
export function Deliveries({ onOpenOrder }: { onOpenOrder: ((id: string) => void) | null }) {
  const { t, locale } = useAdmin();
  const [show, setShow] = useState<DeliveryFilter>("open");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AdminDelivery[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      api.deliveries(show, q.trim()).then(
        (r) => setItems(r.items),
        (e: unknown) => {
          setItems([]);
          setMessage(t("admin.saveFailed", { message: String(e) }));
        },
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [show, q, t]);

  const time = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB", {
          dateStyle: "short",
          timeStyle: "short",
        })
      : "—";

  async function check(id: string) {
    setBusy(true);
    try {
      const fresh = await api.checkDelivery(id);
      setItems((list) => list?.map((d) => (d.id === id ? fresh : d)) ?? null);
      setMessage(t("admin.deliveries.checkedNow"));
    } catch {
      setMessage(t("admin.deliveries.checkFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.deliveries.lead")}</p>
      <div className="row">
        <input
          className="search"
          type="search"
          aria-label={t("admin.deliveries.search")}
          placeholder={t("admin.deliveries.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label={t("admin.deliveries.filter")}
          value={show}
          onChange={(e) => setShow(e.target.value as DeliveryFilter)}
        >
          {DeliveryFilter.options.map((f) => (
            <option key={f} value={f}>
              {t(`admin.deliveries.filter.${f}`)}
            </option>
          ))}
        </select>
      </div>
      {message ? <p role="status">{message}</p> : null}
      {items === null ? <p>{t("admin.loading")}</p> : null}
      {items?.length === 0 ? <p>{t("admin.deliveries.empty")}</p> : null}
      {items && items.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>{t("admin.deliveries.order")}</th>
              <th>{t("admin.deliveries.parcel")}</th>
              <th>{t("admin.deliveries.to")}</th>
              <th>{t("admin.colStatus")}</th>
              <th>{t("admin.deliveries.dates")}</th>
              <th>{t("admin.deliveries.checked")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.id}>
                <td className="nowrap">
                  {onOpenOrder ? (
                    <button type="button" className="link-button" onClick={() => onOpenOrder(d.orderId)}>
                      {d.orderNumber}
                    </button>
                  ) : (
                    d.orderNumber
                  )}
                </td>
                <td>
                  {d.number ? <div>№ {d.number}</div> : null}
                  {d.carrier} · {d.trackingNumber}
                </td>
                <td>
                  {d.city}, {d.country}
                </td>
                <td>
                  <span className="status">{t(`admin.deliveries.status.${d.status}`)}</span>
                  {d.late && d.expectedBy ? (
                    <p className="error">
                      {t("admin.deliveries.late", { date: d.expectedBy.split("-").toReversed().join(".") })}
                    </p>
                  ) : null}
                </td>
                <td>
                  {time(d.handedOverAt)} / {time(d.deliveredAt)}
                </td>
                <td>
                  {time(d.lastTrackedAt)}
                  {["handed_over", "out_for_delivery", "exception"].includes(d.status) ? (
                    <div>
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy}
                        onClick={() => void check(d.id)}
                      >
                        {t("admin.deliveries.check")}
                      </button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
