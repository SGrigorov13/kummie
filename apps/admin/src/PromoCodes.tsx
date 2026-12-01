import { ApiRequestError, type AdminPromoCodeList } from "@kummie/contracts";
import { formatMoney, parseAudience } from "@kummie/core";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

/** A local "YYYY-MM-DDTHH:mm" value as an ISO moment with the browser's offset. */
const toIso = (local: string) => new Date(local).toISOString();

type Form = {
  code: string;
  kind: "double_kummies" | "double_value";
  note: string;
  startsAt: string;
  endsAt: string;
  totalUses: string;
  /** Euro, whole; empty: decided later (D-086). */
  maxDiscount: string;
  onePerCustomer: boolean;
  audience: string;
};
const EMPTY: Form = {
  code: "",
  kind: "double_kummies",
  note: "",
  startsAt: "",
  endsAt: "",
  totalUses: "",
  maxDiscount: "",
  onePerCustomer: true,
  audience: "",
};

/** Admin → Промо кодове (D-080, D-085): campaign codes, their uses and stopping one. */
export function PromoCodes() {
  const { t, locale } = useAdmin();
  const [data, setData] = useState<AdminPromoCodeList | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [message, setMessage] = useState("");
  const [caps, setCaps] = useState<Record<string, string>>({});

  useEffect(() => {
    api.promoCodes().then(setData);
  }, []);

  if (!data) return <p>{t("admin.loading")}</p>;
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");
  const fail = (e: unknown) =>
    setMessage(
      t("admin.saveFailed", {
        message: e instanceof ApiRequestError ? (e.body?.message ?? e.message) : String(e),
      }),
    );
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  async function create(event: FormEvent) {
    event.preventDefault();
    const audience = parseAudience(form.audience);
    try {
      setData(
        await api.createPromoCode({
          code: form.code.trim(),
          kind: form.kind,
          note: form.note,
          startsAt: toIso(form.startsAt),
          endsAt: toIso(form.endsAt),
          totalUses: form.totalUses.trim() ? Number(form.totalUses) : null,
          onePerCustomer: form.onePerCustomer,
          maxDiscountCents:
            form.kind === "double_value" && form.maxDiscount.trim() ? Number(form.maxDiscount) * 100 : null,
          audience: audience.length > 0 ? audience : null,
        }),
      );
      setForm(EMPTY);
      setMessage(t("admin.saved"));
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.promo.lead")}</p>
      {message ? <p role="status">{message}</p> : null}
      <form className="panel stack" onSubmit={create}>
        <h2>{t("admin.promo.new")}</h2>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="promo-code">{t("admin.promo.code")}</label>
            <input
              id="promo-code"
              required
              pattern="[A-Za-z0-9-]{3,32}"
              value={form.code}
              onChange={(e) => set({ code: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="field">
            <label htmlFor="promo-kind">{t("admin.promo.kind")}</label>
            <select
              id="promo-kind"
              value={form.kind}
              onChange={(e) => set({ kind: e.target.value as Form["kind"] })}
            >
              <option value="double_kummies">{t("promo.kind.double_kummies")}</option>
              <option value="double_value">{t("promo.kind.double_value")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="promo-note">{t("admin.promo.note")}</label>
            <input id="promo-note" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </div>
        </div>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="promo-start">{t("admin.promo.starts")}</label>
            <input
              id="promo-start"
              type="datetime-local"
              required
              value={form.startsAt}
              onChange={(e) => set({ startsAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="promo-end">{t("admin.promo.ends")}</label>
            <input
              id="promo-end"
              type="datetime-local"
              required
              value={form.endsAt}
              onChange={(e) => set({ endsAt: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="promo-uses">{t("admin.promo.totalUses")}</label>
            <input
              id="promo-uses"
              inputMode="numeric"
              value={form.totalUses}
              onChange={(e) => set({ totalUses: e.target.value.replace(/\D/g, "") })}
            />
          </div>
        </div>
        {form.kind === "double_value" ? (
          <div className="field">
            <label htmlFor="promo-cap">{t("admin.promo.cap")}</label>
            <input
              id="promo-cap"
              inputMode="numeric"
              value={form.maxDiscount}
              onChange={(e) => set({ maxDiscount: e.target.value.replace(/\D/g, "") })}
            />
          </div>
        ) : null}
        <label className="check">
          <input
            type="checkbox"
            checked={form.onePerCustomer}
            onChange={(e) => set({ onePerCustomer: e.target.checked })}
          />
          <span>{t("admin.promo.onePerCustomer")}</span>
        </label>
        <div className="field">
          <label htmlFor="promo-audience">{t("admin.promo.audience")}</label>
          <textarea
            id="promo-audience"
            rows={4}
            value={form.audience}
            onChange={(e) => set({ audience: e.target.value })}
          />
        </div>
        <div className="row">
          <button type="submit" className="btn">
            {t("admin.promo.create")}
          </button>
        </div>
      </form>

      {data.items.length === 0 ? <p>{t("admin.promo.empty")}</p> : null}
      {data.items.map((p) => (
        <article key={p.id} className="panel stack">
          <h2>
            {p.code} · {t(`promo.kind.${p.kind}`)} {p.active ? "" : `· ${t("admin.promo.stopped")}`}
          </h2>
          {p.note ? <p className="note">{p.note}</p> : null}
          <p>
            {when(p.startsAt)} – {when(p.endsAt)}
          </p>
          <p>
            {t("admin.promo.used", { used: p.used, limit: p.totalUses === null ? "" : ` / ${p.totalUses}` })}{" "}
            ·{" "}
            {p.audienceSize === null
              ? t("admin.promo.allMembers")
              : t("admin.promo.listed", { count: p.audienceSize })}
            {p.onePerCustomer ? ` · ${t("admin.promo.perCustomer")}` : ""}
            {p.kind === "double_value"
              ? ` · ${
                  p.maxDiscountCents === null
                    ? t("admin.promo.noCap")
                    : t("admin.promo.capShown", { amount: formatMoney(p.maxDiscountCents, locale) })
                }`
              : ""}
          </p>
          {p.kind === "double_value" ? (
            <div className="row">
              <div className="field">
                <label htmlFor={`cap-${p.id}`}>{t("admin.promo.cap")}</label>
                <input
                  id={`cap-${p.id}`}
                  inputMode="numeric"
                  value={caps[p.id] ?? (p.maxDiscountCents === null ? "" : String(p.maxDiscountCents / 100))}
                  onChange={(e) => setCaps({ ...caps, [p.id]: e.target.value.replace(/\D/g, "") })}
                />
              </div>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  const value = (caps[p.id] ?? "").trim();
                  void api
                    .updatePromoCode(p.id, { maxDiscountCents: value ? Number(value) * 100 : null })
                    .then((list) => {
                      setData(list);
                      setMessage(t("admin.saved"));
                    }, fail);
                }}
              >
                {t("admin.promo.setCap")}
              </button>
            </div>
          ) : null}
          <div className="row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => api.updatePromoCode(p.id, { active: !p.active }).then(setData, fail)}
            >
              {p.active ? t("admin.promo.stop") : t("admin.promo.start")}
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
