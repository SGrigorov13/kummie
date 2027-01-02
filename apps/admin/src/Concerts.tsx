import {
  ApiRequestError,
  type AdminGroupList,
  type AdminTour,
  type TourDateInput,
  type TourInput,
} from "@kummie/contracts";
import {
  businessDay,
  CONCERT_COUNTRIES,
  CONCERT_SOURCES,
  CONCERT_STATUSES,
  SALE_KINDS,
  type Localized,
} from "@kummie/core";
import type { MessageKey } from "@kummie/i18n";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, useAdmin } from "./context";
import { ReviewPanel } from "./ReviewPanel";

const BLANK: Localized = { bg: "", en: "" };
const LANGS = ["bg", "en", "ro"] as const;

const emptyDate = (tour: TourInput): TourDateInput => ({
  date: "",
  time: null,
  country: "DE",
  city: BLANK,
  venue: "",
  address: "",
  status: "announced",
  tickets: [],
  sales: [],
  sourceKind: tour.sourceKind,
  sourceUrl: tour.sourceUrl,
  checkedOn: tour.checkedOn,
});

const emptyTour = (): TourInput => ({
  groupId: "",
  name: BLANK,
  description: null,
  prices: null,
  sourceKind: "agency",
  sourceUrl: "",
  checkedOn: businessDay(new Date()),
  dates: [],
});

const toInput = (tour: AdminTour): TourInput => ({
  groupId: tour.groupId,
  name: tour.name,
  description: tour.description,
  prices: tour.prices,
  sourceKind: tour.sourceKind,
  sourceUrl: tour.sourceUrl,
  checkedOn: tour.checkedOn,
  dates: tour.dates,
});

const day = (iso: string) => iso.split("-").toReversed().join(".");

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/** The same text in the three languages. */
function Texts({
  id,
  label,
  value,
  long = false,
  onChange,
}: {
  id: string;
  label: string;
  value: Localized;
  long?: boolean;
  onChange: (value: Localized) => void;
}) {
  const { t } = useAdmin();
  return (
    <div className="grid-3">
      {LANGS.map((lang) => {
        const props = {
          id: `${id}-${lang}`,
          value: value[lang] ?? "",
          onChange: (e: { target: { value: string } }) => onChange({ ...value, [lang]: e.target.value }),
        };
        return (
          <Field
            key={lang}
            id={props.id}
            label={t("admin.concerts.lang", { label, lang: lang.toUpperCase() })}
          >
            {long ? <textarea rows={4} {...props} /> : <input {...props} />}
          </Field>
        );
      })}
    </div>
  );
}

type Sourced = Pick<TourInput, "sourceKind" | "sourceUrl" | "checkedOn">;

function SourceFields({
  id,
  value,
  onChange,
}: {
  id: string;
  value: Sourced;
  onChange: (patch: Partial<Sourced>) => void;
}) {
  const { t } = useAdmin();
  return (
    <div className="grid-3">
      <Field id={`${id}-kind`} label={t("admin.concerts.sourceKind")}>
        <select
          id={`${id}-kind`}
          value={value.sourceKind}
          onChange={(e) => onChange({ sourceKind: e.target.value as Sourced["sourceKind"] })}
        >
          {CONCERT_SOURCES.map((s) => (
            <option key={s} value={s}>
              {t(`concert.source.${s}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-url`} label={t("admin.concerts.sourceUrl")}>
        <input
          id={`${id}-url`}
          type="url"
          value={value.sourceUrl}
          onChange={(e) => onChange({ sourceUrl: e.target.value })}
        />
      </Field>
      <Field id={`${id}-checked`} label={t("admin.concerts.checkedOn")}>
        <input
          id={`${id}-checked`}
          type="date"
          value={value.checkedOn ?? ""}
          onChange={(e) => onChange({ checkedOn: e.target.value || null })}
        />
      </Field>
    </div>
  );
}

function DateFields({
  n,
  value,
  onChange,
  onRemove,
}: {
  n: number;
  value: TourDateInput;
  onChange: (value: TourDateInput) => void;
  onRemove: () => void;
}) {
  const { t } = useAdmin();
  const id = `tour-date-${n}`;
  const set = (patch: Partial<TourDateInput>) => onChange({ ...value, ...patch });
  const setTicket = (i: number, patch: Partial<TourDateInput["tickets"][number]>) =>
    set({ tickets: value.tickets.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setSale = (i: number, patch: Partial<TourDateInput["sales"][number]>) =>
    set({ sales: value.sales.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const remove = (onClick: () => void) => (
    <button type="button" className="btn btn--secondary" onClick={onClick}>
      {t("admin.concerts.remove")}
    </button>
  );
  return (
    <fieldset className="panel stack">
      <legend>{t("admin.concerts.dateN", { n })}</legend>
      <div className="grid-3">
        <Field id={`${id}-day`} label={t("admin.calendar.date")}>
          <input
            id={`${id}-day`}
            type="date"
            required
            value={value.date}
            onChange={(e) => set({ date: e.target.value })}
          />
        </Field>
        <Field id={`${id}-time`} label={t("admin.concerts.time")}>
          <input
            id={`${id}-time`}
            type="time"
            value={value.time ?? ""}
            onChange={(e) => set({ time: e.target.value || null })}
          />
        </Field>
        <Field id={`${id}-status`} label={t("status")}>
          <select
            id={`${id}-status`}
            value={value.status}
            onChange={(e) => set({ status: e.target.value as TourDateInput["status"] })}
          >
            {CONCERT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`concert.status.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-country`} label={t("concert.filter.country")}>
          <select
            id={`${id}-country`}
            value={value.country}
            onChange={(e) => set({ country: e.target.value as TourDateInput["country"] })}
          >
            {CONCERT_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {t(`country.${c}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-venue`} label={t("admin.concerts.venue")}>
          <input id={`${id}-venue`} value={value.venue} onChange={(e) => set({ venue: e.target.value })} />
        </Field>
        <Field id={`${id}-address`} label={t("admin.concerts.address")}>
          <input
            id={`${id}-address`}
            value={value.address}
            onChange={(e) => set({ address: e.target.value })}
          />
        </Field>
      </div>
      <Texts
        id={`${id}-city`}
        label={t("admin.concerts.city")}
        value={value.city}
        onChange={(city) => set({ city })}
      />
      {value.tickets.map((s, i) => (
        <div key={i} className="grid-3">
          <Field id={`${id}-seller-${i}`} label={t("admin.concerts.seller")}>
            <input
              id={`${id}-seller-${i}`}
              value={s.name}
              onChange={(e) => setTicket(i, { name: e.target.value })}
            />
          </Field>
          <Field id={`${id}-ticket-${i}`} label={t("admin.concerts.ticketUrl")}>
            <input
              id={`${id}-ticket-${i}`}
              type="url"
              value={s.url}
              onChange={(e) => setTicket(i, { url: e.target.value })}
            />
          </Field>
          <div className="row">{remove(() => set({ tickets: value.tickets.filter((_, j) => j !== i) }))}</div>
        </div>
      ))}
      {value.sales.map((s, i) => (
        <div key={i} className="grid-3">
          <Field id={`${id}-sale-${i}`} label={t("admin.concerts.sale")}>
            <select
              id={`${id}-sale-${i}`}
              value={s.kind}
              onChange={(e) => setSale(i, { kind: e.target.value as (typeof SALE_KINDS)[number] })}
            >
              {SALE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`concert.sale.${k}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-sale-day-${i}`} label={t("admin.concerts.saleDate")}>
            <input
              id={`${id}-sale-day-${i}`}
              type="date"
              value={s.date}
              onChange={(e) => setSale(i, { date: e.target.value })}
            />
          </Field>
          <Field id={`${id}-sale-time-${i}`} label={t("admin.concerts.saleTime")}>
            <span className="row">
              <input
                id={`${id}-sale-time-${i}`}
                type="time"
                value={s.time}
                onChange={(e) => setSale(i, { time: e.target.value })}
              />
              {remove(() => set({ sales: value.sales.filter((_, j) => j !== i) }))}
            </span>
          </Field>
        </div>
      ))}
      <div className="row">
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => set({ tickets: [...value.tickets, { name: "", url: "" }] })}
        >
          {t("admin.concerts.addSeller")}
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => set({ sales: [...value.sales, { kind: "general", date: "", time: "" }] })}
        >
          {t("admin.concerts.addSale")}
        </button>
      </div>
      <SourceFields id={id} value={value} onChange={set} />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onRemove}>
          {t("admin.concerts.removeDate")}
        </button>
      </div>
    </fieldset>
  );
}

/**
 * Admin → Концерти (D14, D-129): a tour with all its dates on one screen. Admin and content prepare
 * it; only an admin publishes, returns it with a note or changes what is already on the site.
 */
export function Concerts() {
  const { t, locale, staff } = useAdmin();
  const isAdmin = staff.role === "admin";
  const [list, setList] = useState<AdminTour[] | null>(null);
  const [groups, setGroups] = useState<AdminGroupList | null>(null);
  const [form, setForm] = useState<TourInput | null>(null);
  const [saved, setSaved] = useState<AdminTour | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api.tours().then((r) => setList(r.items));
    api.groupsForStaff().then(setGroups);
  }, []);

  if (!list || !groups) return <p>{t("admin.loading")}</p>;

  const problemText = (p: AdminTour["problems"][number]) =>
    [
      p.row ? `${t("admin.concerts.dateN", { n: p.row })}: ` : "",
      p.locale ? `${p.locale.toUpperCase()}: ` : "",
      t(`admin.concerts.problem.${p.code}` as MessageKey),
    ].join("");

  const open = (tour: AdminTour | null) => {
    setSaved(tour);
    setForm(tour ? toInput(tour) : emptyTour());
    setDirty(false);
    setMessage(null);
    window.scrollTo({ top: 0 });
  };
  const set = (patch: Partial<TourInput>) => {
    setForm((f) => f && { ...f, ...patch });
    setDirty(true);
  };

  /** Runs one action and shows the tour as the server saved it. */
  async function act(work: () => Promise<AdminTour>, done: MessageKey = "admin.saved") {
    setBusy(true);
    setMessage(null);
    try {
      const tour = await work();
      open(tour);
      setMessage({ kind: "ok", text: t(done) });
      setList((await api.tours()).items);
      return true;
    } catch (e) {
      const body =
        e instanceof ApiRequestError
          ? (e.body as { message?: string; problems?: AdminTour["problems"] } | null)
          : null;
      setMessage({
        kind: "error",
        text: body?.problems?.length
          ? body.problems.map(problemText).join("; ")
          : t("admin.saveFailed", { message: body?.message ?? String(e) }),
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!form)
    return (
      <section className="stack">
        <p className="note">{t("admin.concerts.lead")}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => open(null)}>
            {t("admin.concerts.new")}
          </button>
        </div>
        {list.length === 0 ? <p>{t("admin.concerts.empty")}</p> : null}
        {list.map((tour) => (
          <article key={tour.id} className="panel stack">
            <h3>
              {tour.groupName}: {tour.name[locale === "bg" ? "bg" : "en"] || "—"}
            </h3>
            <p className="note">
              {t(`admin.concerts.status.${tour.status}`)}
              {tour.dates.length
                ? ` · ${t("concert.tourMeta", {
                    n: tour.dates.length,
                    period: [
                      ...new Set([tour.dates[0], tour.dates.at(-1)].map((d) => day(d?.date ?? ""))),
                    ].join("–"),
                  })}`
                : ""}
              {tour.corrections ? ` · ${t("admin.calendar.corrections", { count: tour.corrections })}` : ""} ·{" "}
              {t("admin.groups.followers", { count: tour.followers })}
            </p>
            <div className="row">
              <button type="button" className="btn btn--secondary" onClick={() => open(tour)}>
                {t("admin.calendar.edit")}
              </button>
            </div>
          </article>
        ))}
      </section>
    );

  const live = saved?.status === "published";
  const readOnly = live && !isAdmin;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (!saved) return void act(() => api.newTour(form));
    if (live && !window.confirm(t("admin.concerts.saveLiveConfirm", { count: saved.followers }))) return;
    await act(() => api.saveTour(saved.id, form));
  }

  return (
    <section className="stack">
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={() => setForm(null)}>
          {t("admin.concerts.back")}
        </button>
        {saved ? <span className="note">{t(`admin.concerts.status.${saved.status}`)}</span> : null}
      </div>
      {message ? (
        <p role="status" className={message.kind}>
          {message.text}
        </p>
      ) : null}
      {isAdmin ? null : <p className="note">{t("admin.concerts.onlyAdmin")}</p>}
      <form className="stack" onSubmit={save}>
        <div className="panel stack">
          <Field id="tour-group" label={t("admin.calendar.group")}>
            <select
              id="tour-group"
              required
              value={form.groupId}
              onChange={(e) => set({ groupId: e.target.value })}
            >
              <option value="">—</option>
              {groups.items.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
          <Texts
            id="tour-name"
            label={t("admin.concerts.name")}
            value={form.name}
            onChange={(name) => set({ name })}
          />
          <Texts
            id="tour-description"
            label={t("admin.concerts.description")}
            value={form.description ?? BLANK}
            long
            onChange={(description) => set({ description })}
          />
          <Texts
            id="tour-prices"
            label={t("admin.concerts.prices")}
            value={form.prices ?? BLANK}
            onChange={(prices) => set({ prices })}
          />
          <SourceFields id="tour-source" value={form} onChange={set} />
        </div>
        <h2>{t("admin.concerts.dates")}</h2>
        {form.dates.map((d, i) => (
          <DateFields
            key={d.id ?? `new-${i}`}
            n={i + 1}
            value={d}
            onChange={(next) => set({ dates: form.dates.map((x, j) => (j === i ? next : x)) })}
            onRemove={() => {
              if (live && d.id && !window.confirm(t("admin.concerts.removeLive"))) return;
              set({ dates: form.dates.filter((_, j) => j !== i) });
            }}
          />
        ))}
        <div className="row">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => set({ dates: [...form.dates, emptyDate(form)] })}
          >
            {t("admin.concerts.addDate")}
          </button>
          <button type="submit" className="btn" disabled={busy || readOnly}>
            {t("admin.concerts.save")}
          </button>
        </div>
      </form>
      {saved ? (
        <div className="panel stack">
          {saved.problems.length ? (
            <div className="error">
              <p>{t("admin.concerts.toFix")}</p>
              <ul>
                {saved.problems.map((p) => (
                  <li key={`${p.code}${p.locale}${p.row}`}>{problemText(p)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {dirty ? <p className="note">{t("admin.concerts.saveFirst")}</p> : null}
          <div className="row">
            {saved.status === "draft" ? (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={busy || dirty}
                onClick={() => void act(() => api.submitTour(saved.id))}
              >
                {t("admin.concerts.submit")}
              </button>
            ) : null}
            {isAdmin && !live ? (
              <button
                type="button"
                className="btn"
                disabled={busy || dirty || saved.problems.length > 0}
                onClick={() => {
                  if (window.confirm(t("admin.concerts.publishConfirm", { count: saved.followers })))
                    void act(() => api.publishTour(saved.id), "admin.concerts.status.published");
                }}
              >
                {t("admin.concerts.publish")}
              </button>
            ) : null}
            {isAdmin && live ? (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={() => void act(() => api.unpublishTour(saved.id))}
              >
                {t("admin.concerts.unpublish")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {saved && isAdmin ? (
        <ReviewPanel
          review={saved.review}
          live={live}
          busy={busy || dirty}
          returnedKey="admin.review.returnedOnTour"
          onReturn={(note) => act(() => api.returnTour(saved.id, note))}
          onFixed={() => void act(() => api.submitTour(saved.id))}
        />
      ) : saved?.review ? (
        <div className="panel stack">
          <h3>{t("admin.review.title")}</h3>
          <p className="review-note">{saved.review.note}</p>
        </div>
      ) : null}
    </section>
  );
}
