import {
  ApiRequestError,
  type AdminArticle,
  type AdminArticleList,
  type ArticleInput,
} from "@kummie/contracts";
import { slugify } from "@kummie/core";
import type { MessageKey } from "@kummie/i18n";
import { useEffect, useState, type ChangeEvent } from "react";
import { ArticlePreview } from "./ArticlePreview";
import { api, useAdmin } from "./context";
import { ReviewPanel } from "./ReviewPanel";

type Locale = "bg" | "en";
const LOCALES: Locale[] = ["bg", "en"];

const FILTERS = ["all", "todo", "returned", "done"] as const;
type Filter = (typeof FILTERS)[number];
const groupOf = (a: AdminArticleList["items"][number]): Filter =>
  a.status === "published" ? "done" : a.review && !a.review.fixedAt ? "returned" : "todo";

const toInput = (a: AdminArticle): ArticleInput => ({
  title: a.title,
  lead: a.lead,
  body: a.body,
  slug: a.slug,
  coverImageId: a.coverImageId,
  coverAlt: a.coverAlt,
});

/** A local "YYYY-MM-DDTHH:mm" value as an ISO moment with the browser's offset. */
const toIso = (local: string) => new Date(local).toISOString();

/**
 * Admin → Съдържание (M4 part 1, D-087, D-088): KUMMIE Magazine and Chingu Desk articles. Both
 * languages are required before publishing; Chingu Desk is checked for pressure words and contact
 * details. Roles admin and content.
 */
export function Articles() {
  const { t, locale } = useAdmin();
  const [list, setList] = useState<AdminArticleList | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    if (!openId) api.articles().then(setList);
  }, [openId]);

  if (openId) return <ArticleEditor id={openId} onClose={() => setOpenId(null)} />;
  if (!list) return <p>{t("admin.loading")}</p>;
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");
  const shown = list.items.filter((a) => filter === "all" || groupOf(a) === filter);

  async function create(section: "magazine" | "teen") {
    const article = await api.newArticle(section);
    setOpenId(article.id);
  }

  return (
    <section className="stack">
      <p className="note">{t("admin.articles.lead")}</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => void create("magazine")}>
          {t("admin.articles.newMagazine")}
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => void create("teen")}>
          {t("admin.articles.newTeen")}
        </button>
      </div>
      <div className="row">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={filter === f ? "btn" : "btn btn--secondary"}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {t(`admin.review.filter.${f}`)} (
            {list.items.filter((a) => f === "all" || groupOf(a) === f).length})
          </button>
        ))}
      </div>
      {list.items.length === 0 ? <p>{t("admin.articles.empty")}</p> : null}
      {shown.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>{t("admin.articles.section")}</th>
              <th>{t("admin.articles.title")}</th>
              <th>{t("admin.articles.status")}</th>
              <th>{t("admin.articles.updated")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.id}>
                <td>{t(`admin.articles.section.${a.section}`)}</td>
                <td>
                  <button type="button" className="link-button" onClick={() => setOpenId(a.id)}>
                    {a.title.bg || a.title.en || t("admin.articles.untitled")}
                  </button>
                </td>
                <td>
                  {a.live
                    ? t("admin.articles.live")
                    : a.status === "published" && a.publishAt
                      ? t("admin.articles.scheduled", { date: when(a.publishAt) })
                      : a.review
                        ? t(a.review.fixedAt ? "admin.review.fixed" : "admin.review.returned")
                        : t("admin.articles.draft")}
                </td>
                <td>{when(a.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

function ArticleEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, locale } = useAdmin();
  const [article, setArticle] = useState<AdminArticle | null>(null);
  const [form, setForm] = useState<ArticleInput | null>(null);
  const [previewLocale, setPreviewLocale] = useState<Locale>("bg");
  const [publishAt, setPublishAt] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.article(id).then((a) => {
      setArticle(a);
      setForm(toInput(a));
    });
  }, [id]);

  if (!article || !form) return <p>{t("admin.loading")}</p>;
  const draft = form;
  const dirty = JSON.stringify(form) !== JSON.stringify(toInput(article));
  const when = (iso: string) => new Date(iso).toLocaleString(locale === "bg" ? "bg-BG" : "en-GB");

  const set = <K extends keyof ArticleInput>(key: K, lang: Locale, value: string) =>
    setForm({ ...form, [key]: { ...(form[key] as { bg: string; en: string }), [lang]: value } });

  const problemText = (p: AdminArticle["problems"][number]) =>
    `${p.locale ? `${p.locale.toUpperCase()}: ` : ""}${t(`admin.articles.problem.${p.code}` as MessageKey, {
      detail: p.detail ?? "",
    })}`;

  async function run(action: () => Promise<AdminArticle>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      const updated = await action();
      setArticle(updated);
      setForm(toInput(updated));
      setMessage(done);
    } catch (e) {
      const body =
        e instanceof ApiRequestError ? (e.body as { error?: string; message?: string } | null) : null;
      setMessage(
        body?.error === "article_slug_taken"
          ? t("admin.articles.slugTaken")
          : body?.error === "article_has_problems"
            ? t("admin.articles.hasProblems")
            : t("admin.saveFailed", { message: body?.message ?? String(e) }),
      );
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(() => api.saveArticle(id, form), t("admin.saved"));
  const publish = (at: string | null) =>
    run(async () => {
      if (dirty) await api.saveArticle(id, form);
      return api.publishArticle(id, at);
    }, t("admin.articles.publishedMsg"));

  /** Returning keeps unsaved text in the form, so nothing typed is lost. */
  async function review(action: () => Promise<AdminArticle>, done: string) {
    setBusy(true);
    try {
      setArticle(await action());
      setMessage(done);
      return true;
    } catch (e) {
      setMessage(t("admin.saveFailed", { message: e instanceof Error ? e.message : String(e) }));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await run(async () => {
      if (dirty) await api.saveArticle(id, draft);
      return api.uploadArticleImage(id, file);
    }, t("admin.saved"));
  }

  const insertImage = (imageId: string, lang: Locale) =>
    set("body", lang, `${form.body[lang].replace(/\s*$/, "")}\n\n![](image:${imageId})\n`);

  return (
    <section className="stack">
      <div className="row">
        <button type="button" className="link-button" onClick={onClose}>
          ← {t("admin.articles.back")}
        </button>
      </div>
      <h2>
        {t(`admin.articles.section.${article.section}`)} · {article.byline}
      </h2>
      <p className="note">
        {article.live
          ? t("admin.articles.live")
          : article.status === "published" && article.publishAt
            ? t("admin.articles.scheduled", { date: when(article.publishAt) })
            : t("admin.articles.draft")}
        {article.section === "teen" ? ` · ${t("admin.articles.teenRules")}` : ""}
      </p>
      {message ? <p role="status">{message}</p> : null}

      <div className="editor">
        <div className="stack">
          <div className="grid-2">
            {LOCALES.map((lang) => (
              <div key={lang} className="stack">
                <div className="field">
                  <label htmlFor={`title-${lang}`}>
                    {t("admin.articles.title")} ({lang.toUpperCase()})
                  </label>
                  <input
                    id={`title-${lang}`}
                    maxLength={200}
                    value={form.title[lang]}
                    onChange={(e) => set("title", lang, e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`slug-${lang}`}>
                    {t("admin.articles.slug")} ({lang.toUpperCase()})
                  </label>
                  <input
                    id={`slug-${lang}`}
                    maxLength={80}
                    value={form.slug[lang]}
                    onChange={(e) => set("slug", lang, e.target.value)}
                  />
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => set("slug", lang, slugify(form.title[lang]))}
                  >
                    {t("admin.articles.slugFromTitle")}
                  </button>
                </div>
                <div className="field">
                  <label htmlFor={`lead-${lang}`}>
                    {t("admin.articles.leadField")} ({lang.toUpperCase()})
                  </label>
                  <textarea
                    id={`lead-${lang}`}
                    rows={3}
                    maxLength={600}
                    value={form.lead[lang]}
                    onChange={(e) => set("lead", lang, e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`body-${lang}`}>
                    {t("admin.articles.body")} ({lang.toUpperCase()})
                  </label>
                  <textarea
                    id={`body-${lang}`}
                    className="mono"
                    rows={22}
                    value={form.body[lang]}
                    onChange={(e) => set("body", lang, e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`cover-alt-${lang}`}>
                    {t("admin.articles.coverAlt")} ({lang.toUpperCase()})
                  </label>
                  <input
                    id={`cover-alt-${lang}`}
                    maxLength={300}
                    value={form.coverAlt[lang]}
                    onChange={(e) => set("coverAlt", lang, e.target.value)}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="note">{t("admin.articles.syntax")}</p>

          <h3>{t("admin.articles.preview")}</h3>
          <div className="row">
            {LOCALES.map((lang) => (
              <button
                key={lang}
                type="button"
                className={lang === previewLocale ? "btn" : "btn btn--secondary"}
                onClick={() => setPreviewLocale(lang)}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="panel">
            <h1>{form.title[previewLocale]}</h1>
            <p>
              <strong>{form.lead[previewLocale]}</strong>
            </p>
            <ArticlePreview
              article={article}
              body={form.body[previewLocale]}
              locale={previewLocale}
              productsLabel={t("article.productsLabel")}
            />
          </div>
        </div>

        <aside className="editor__side stack">
          <div className="panel stack">
            <button type="button" className="btn" disabled={busy || !dirty} onClick={() => void save()}>
              {t("admin.articles.save")}
            </button>
            {article.problems.length > 0 ? (
              <>
                <p className="error">{t("admin.articles.problems")}</p>
                <ul className="checklist">
                  {article.problems.map((p, i) => (
                    <li key={i}>{problemText(p)}</li>
                  ))}
                </ul>
                {dirty ? <p className="note">{t("admin.articles.problemsAfterSave")}</p> : null}
              </>
            ) : (
              <p className="ok">{t("admin.articles.ready")}</p>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy || article.problems.length > 0}
              onClick={() => void publish(null)}
            >
              {article.live ? t("admin.articles.republish") : t("admin.articles.publishNow")}
            </button>
            <div className="field">
              <label htmlFor="publish-at">{t("admin.articles.publishAt")}</label>
              <input
                id="publish-at"
                type="datetime-local"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy || !publishAt || article.problems.length > 0}
              onClick={() => void publish(toIso(publishAt))}
            >
              {t("admin.articles.schedule")}
            </button>
            {article.status === "published" ? (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={() => void run(() => api.unpublishArticle(id), t("admin.articles.unpublishedMsg"))}
              >
                {t("admin.articles.unpublish")}
              </button>
            ) : null}
          </div>

          <ReviewPanel
            review={article.review}
            live={article.status === "published"}
            busy={busy}
            onReturn={(note) => review(() => api.returnArticle(id, note), t("admin.review.returnedMsg"))}
            onFixed={() => void review(() => api.articleFixed(id), t("admin.review.fixedMsg"))}
          />

          <div className="panel stack">
            <h3>{t("admin.articles.images")}</h3>
            <label className="btn btn--secondary">
              {t("admin.articles.upload")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                hidden
                onChange={upload}
              />
            </label>
            <p className="note">{t("admin.articles.imageRules")}</p>
            {article.images.map((img) => (
              <div key={img.id} className="stack">
                <img src={img.thumbUrl} alt="" width={160} />
                <div className="row">
                  {LOCALES.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      className="link-button"
                      onClick={() => insertImage(img.id, lang)}
                    >
                      {t("admin.articles.insert", { lang: lang.toUpperCase() })}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      setForm({ ...form, coverImageId: form.coverImageId === img.id ? null : img.id })
                    }
                  >
                    {form.coverImageId === img.id
                      ? t("admin.articles.coverRemove")
                      : t("admin.articles.coverSet")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}
