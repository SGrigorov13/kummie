import { ApiRequestError, type AdminHome, type HomeSettingsInput } from "@kummie/contracts";
import { businessDay, HOME_PRODUCTS, REFERRAL_FIRST_KUMMIES, type Localized } from "@kummie/core";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
const PHOTO_ERRORS = ["image_too_small", "image_unsupported", "image_too_large"] as const;
type Product = Awaited<ReturnType<typeof api.listProducts>>["items"][number];
const ALT_LABELS = {
  bg: "admin.photos.altBg",
  en: "admin.photos.altEn",
  ro: "admin.photos.altRo",
} as const;
const BLANK: Localized = { bg: "", en: "" };

/** A list of published products; empty = chosen by the rule. */
function ProductSelect({
  id,
  label,
  value,
  products,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  products: readonly Product[];
  onChange: (slug: string) => void;
}) {
  const { t } = useAdmin();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("admin.home.auto")}</option>
        {/* A chosen product that is no longer published: the site already skips it. */}
        {value && !products.some((p) => p.slug === value) ? (
          <option value={value}>{t("admin.home.gone", { name: value })}</option>
        ) : null}
        {products.map((p) => (
          <option key={p.id} value={p.slug}>
            {p.title}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Admin → Начална страница (D17): the pinned KUMMIE Pick and event, the products of "Нови и
 * предзаказ", and the text and photo of the "Доведи приятел" card. Everything left empty follows
 * the rules in @kummie/core.
 */
export function HomeSettings() {
  const { t } = useAdmin();
  const [home, setHome] = useState<AdminHome | null>(null);
  const [form, setForm] = useState<HomeSettingsInput | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [events, setEvents] = useState<{ id: string; label: string }[]>([]);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.home().then((h) => {
      const { referralImage: _image, ...input } = h;
      setHome(h);
      setForm(input);
    });
    api.listProducts().then((r) => setProducts(r.items.filter((p) => p.status === "published")));
    Promise.all([api.comebacks(), api.tours()]).then(([comebacks, tours]) => {
      const live = <T extends { status: string }>(items: T[]) =>
        items.filter((i) => i.status === "published");
      setEvents(
        [
          ...live(comebacks.items).map((c) => ({
            id: c.id,
            date: c.date,
            name: `${c.groupName} · ${c.title.bg}`,
          })),
          ...live(tours.items).flatMap((tour) =>
            tour.dates.flatMap((d) =>
              d.id
                ? [{ id: d.id, date: d.date, name: `${tour.groupName} · ${tour.name.bg}, ${d.city.bg}` }]
                : [],
            ),
          ),
        ]
          .filter((e) => e.date >= businessDay(new Date()))
          .toSorted((a, b) => a.date.localeCompare(b.date))
          .map((e) => ({ id: e.id, label: `${e.date.split("-").toReversed().join(".")} · ${e.name}` })),
      );
    });
  }, []);

  if (!home || !form) return <p>{t("admin.loading")}</p>;
  const set = (patch: Partial<HomeSettingsInput>) => setForm({ ...form, ...patch });
  const text = form.referralText ?? BLANK;
  const setText = (next: Localized) => set({ referralText: next.bg || next.en || next.ro ? next : null });

  /** Only the photo changes here: unsaved fields of the form stay as they are. */
  async function photo(work: () => Promise<AdminHome>) {
    setBusy(true);
    setMessage(null);
    try {
      setHome(await work());
      setMessage({ kind: "ok", text: t("admin.saved") });
    } catch (e) {
      const code = e instanceof ApiRequestError ? e.body?.error : undefined;
      const known = PHOTO_ERRORS.find((k) => k === code);
      setMessage({
        kind: "error",
        text: known ? t(`admin.photos.err.${known}`) : t("admin.saveFailed", { message: String(e) }),
      });
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (form.referralText && !(form.referralText.bg.trim() && form.referralText.en.trim())) {
      setMessage({ kind: "error", text: t("admin.home.bothLanguages") });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const input = { ...form, productSlugs: [...new Set(form.productSlugs.filter(Boolean))] };
      const { referralImage: _image, ...saved } = await api.saveHome(input);
      setForm(saved);
      setMessage({ kind: "ok", text: t("admin.saved") });
    } catch (e) {
      setMessage({ kind: "error", text: t("admin.saveFailed", { message: String(e) }) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.home.lead")}</p>
      <form className="stack" onSubmit={save}>
        <div className="panel stack">
          <h2>{t("admin.home.hero")}</h2>
          <div className="grid-2">
            <ProductSelect
              id="home-pick"
              label={t("admin.home.pick")}
              value={form.pickSlug ?? ""}
              products={products}
              onChange={(slug) => set({ pickSlug: slug || null })}
            />
            <div className="field">
              <label htmlFor="home-event">{t("admin.home.event")}</label>
              <select
                id="home-event"
                value={form.eventId ?? ""}
                onChange={(e) => set({ eventId: e.target.value || null })}
              >
                <option value="">{t("admin.home.auto")}</option>
                {form.eventId && !events.some((c) => c.id === form.eventId) ? (
                  <option value={form.eventId}>{t("admin.home.eventGone")}</option>
                ) : null}
                {events.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="note">{t("admin.home.heroRule")}</p>
        </div>

        <div className="panel stack">
          <h2>{t("admin.home.products")}</h2>
          <div className="grid-2">
            {Array.from({ length: HOME_PRODUCTS }, (_, i) => (
              <ProductSelect
                key={i}
                id={`home-product-${i}`}
                label={`${i + 1}.`}
                value={form.productSlugs[i] ?? ""}
                products={products}
                onChange={(slug) =>
                  set({
                    productSlugs: Array.from({ length: HOME_PRODUCTS }, (__, j) =>
                      j === i ? slug : (form.productSlugs[j] ?? ""),
                    ),
                  })
                }
              />
            ))}
          </div>
          <p className="note">{t("admin.home.productsRule")}</p>
        </div>

        <div className="panel stack">
          <h2>{t("referral.title")}</h2>
          <p className="note">{t("admin.home.referRule", { n: REFERRAL_FIRST_KUMMIES })}</p>
          <div className="grid-3">
            {(["bg", "en", "ro"] as const).map((lang) => (
              <div className="field" key={lang}>
                <label htmlFor={`home-text-${lang}`}>
                  {t("admin.home.text", { lang: lang.toUpperCase() })}
                </label>
                <input
                  id={`home-text-${lang}`}
                  maxLength={200}
                  value={text[lang] ?? ""}
                  placeholder={t("admin.home.textStandard")}
                  onChange={(e) => setText({ ...text, [lang]: e.target.value })}
                />
              </div>
            ))}
            {(["bg", "en", "ro"] as const).map((lang) => (
              <div className="field" key={`alt-${lang}`}>
                <label htmlFor={`home-alt-${lang}`}>{t(ALT_LABELS[lang])}</label>
                <input
                  id={`home-alt-${lang}`}
                  maxLength={200}
                  value={form.referralAlt[lang] ?? ""}
                  onChange={(e) => set({ referralAlt: { ...form.referralAlt, [lang]: e.target.value } })}
                />
              </div>
            ))}
          </div>
          {home.referralImage ? (
            <div className="row">
              <img
                src={home.referralImage.url}
                alt={form.referralAlt.bg}
                width={120}
                height={Math.round((120 * home.referralImage.height) / home.referralImage.width)}
              />
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(t("admin.photos.confirmDelete")))
                    void photo(() => api.removeHomePhoto());
                }}
              >
                {t("admin.photos.delete")}
              </button>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="home-photo">{t("admin.home.photo")}</label>
            <input
              id="home-photo"
              type="file"
              accept={ACCEPT}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void photo(() => api.setHomePhoto(file));
              }}
            />
            <small>{t("admin.home.photoRules")}</small>
          </div>
        </div>

        {message ? (
          <p className={message.kind === "ok" ? "ok" : "error"} role="status">
            {message.text}
          </p>
        ) : null}
        <div className="row">
          <button type="submit" className="btn" disabled={busy}>
            {t("admin.save")}
          </button>
        </div>
      </form>
    </section>
  );
}
