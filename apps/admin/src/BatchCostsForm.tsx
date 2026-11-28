import type { BatchDetail } from "@kummie/contracts";
import { parseEuroToCents } from "@kummie/core";
import { useState, type FormEvent } from "react";
import { api, centsToEuroInput, useAdmin } from "./context";

/**
 * Сборна поръчка → Разходи за доставката (D-074): transport, duties and other costs of the
 * shipment, spread over its products for the landed cost and the margin report. Admin only.
 */
export function BatchCostsForm({
  batch,
  onSaved,
}: {
  batch: BatchDetail;
  onSaved: (b: BatchDetail) => void;
}) {
  const { t } = useAdmin();
  const [values, setValues] = useState({
    transport: centsToEuroInput(batch.costs.transportCents),
    duty: centsToEuroInput(batch.costs.dutyCents),
    other: centsToEuroInput(batch.costs.otherCents),
  });
  const [message, setMessage] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    const cents = (v: string) => (v.trim() === "" ? 0 : (parseEuroToCents(v) ?? null));
    const transportCents = cents(values.transport);
    const dutyCents = cents(values.duty);
    const otherCents = cents(values.other);
    if (transportCents === null || dutyCents === null || otherCents === null) {
      setMessage(t("admin.checkFields", { fields: t("admin.ops.costs") }));
      return;
    }
    try {
      onSaved(await api.saveBatchCosts(batch.id, { transportCents, dutyCents, otherCents }));
      setMessage(t("admin.saved"));
    } catch (e) {
      setMessage(t("admin.saveFailed", { message: e instanceof Error ? e.message : String(e) }));
    }
  }

  const field = (key: keyof typeof values, label: Parameters<typeof t>[0]) => (
    <div className="field">
      <label htmlFor={`cost-${key}`}>{t(label)}</label>
      <input
        id={`cost-${key}`}
        inputMode="decimal"
        value={values[key]}
        onChange={(e) => setValues({ ...values, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <form className="stack" onSubmit={save}>
      <h3>{t("admin.ops.costs")}</h3>
      <p className="note">{t("admin.ops.costsLead")}</p>
      <div className="grid-3">
        {field("transport", "admin.ops.costTransport")}
        {field("duty", "admin.ops.costDuty")}
        {field("other", "admin.ops.costOther")}
      </div>
      <div className="row">
        <button type="submit" className="btn btn--secondary">
          {t("admin.save")}
        </button>
        {message ? <span role="status">{message}</span> : null}
      </div>
    </form>
  );
}
