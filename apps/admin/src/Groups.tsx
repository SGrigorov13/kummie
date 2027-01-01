import { ApiRequestError, type AdminGroup, type AdminGroupList } from "@kummie/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAdmin } from "./context";
import { ReviewPanel } from "./ReviewPanel";

type Form = {
  name: string;
  aka: string;
  generation: number;
  agency: string;
  debutDate: string;
  fandom: string;
  colors: string;
  lightstick: string;
  members: string;
  descriptionBg: string;
  descriptionEn: string;
  links: string;
  checked: boolean;
};

const FILTERS = ["todo", "returned", "done"] as const;
type Filter = (typeof FILTERS)[number];
const groupOf = (g: AdminGroupList["items"][number]): Filter =>
  !g.editorialCheck ? "done" : g.review && !g.review.fixedAt ? "returned" : "todo";

const toForm = (g: AdminGroup): Form => ({
  name: g.name,
  aka: g.aka ?? "",
  generation: g.generation,
  agency: g.agency,
  debutDate: g.debutDate ?? "",
  fandom: g.fandom,
  colors: g.colors,
  lightstick: g.lightstick,
  members: g.members.join("\n"),
  descriptionBg: g.description.bg,
  descriptionEn: g.description.en,
  links: g.links.map((l) => `${l.label} | ${l.url}`).join("\n"),
  checked: !g.editorialCheck,
});

/** Admin → Групи (M4 part 2): facts as text and official links, the editorial check (D-012). */
export function Groups() {
  const { t } = useAdmin();
  const [list, setList] = useState<AdminGroupList | null>(null);
  const [filter, setFilter] = useState<Filter>("todo");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!openId) api.groupsForStaff().then(setList);
  }, [openId]);

  if (openId) return <GroupEditor id={openId} onClose={() => setOpenId(null)} />;
  if (!list) return <p>{t("admin.loading")}</p>;
  const q = query.trim().toLowerCase();
  const shown = list.items.filter((g) => groupOf(g) === filter && (!q || g.name.toLowerCase().includes(q)));

  return (
    <section className="stack">
      <p className="note">{t("admin.groups.lead")}</p>
      <div className="row">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={filter === f ? "btn" : "btn btn--secondary"}
            onClick={() => setFilter(f)}
          >
            {t(f === "returned" ? "admin.review.filter.returned" : `admin.groups.filter.${f}`)} (
            {list.items.filter((g) => groupOf(g) === f).length})
          </button>
        ))}
        <input
          className="search"
          aria-label={t("admin.groups.search")}
          placeholder={t("admin.groups.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ul className="checklist">
        {shown.map((g) => (
          <li key={g.id}>
            <button type="button" className="link-button" onClick={() => setOpenId(g.id)}>
              {g.name}
            </button>{" "}
            <span className="note">
              · {g.generation}
              {g.review?.fixedAt ? ` · ${t("admin.review.fixed")}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GroupEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useAdmin();
  const [group, setGroup] = useState<AdminGroup | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.groupForStaff(id).then((g) => {
      setGroup(g);
      setForm(toForm(g));
    });
  }, [id]);

  if (!group || !form) return <p>{t("admin.loading")}</p>;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  /** Returning keeps unsaved text in the form, so nothing typed is lost. */
  async function review(action: () => Promise<AdminGroup>, done: string) {
    setBusy(true);
    try {
      const updated = await action();
      setGroup(updated);
      setForm((f) => f && { ...f, checked: !updated.editorialCheck });
      setMessage(done);
      return true;
    } catch (e) {
      setMessage(t("admin.saveFailed", { message: e instanceof Error ? e.message : String(e) }));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    try {
      const saved = await api.saveGroup(id, {
        name: form.name,
        aka: form.aka.trim() || null,
        generation: form.generation,
        agency: form.agency,
        debutDate: form.debutDate || null,
        fandom: form.fandom,
        colors: form.colors,
        lightstick: form.lightstick,
        members: form.members
          .split("\n")
          .map((m) => m.trim())
          .filter(Boolean),
        description: { bg: form.descriptionBg, en: form.descriptionEn },
        links: form.links
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [label = "", url = ""] = line.split("|").map((p) => p.trim());
            return { label, url };
          }),
        checked: form.checked,
      });
      setGroup(saved);
      setForm(toForm(saved));
      setMessage(t("admin.saved"));
    } catch (e) {
      setMessage(
        t("admin.saveFailed", {
          message: e instanceof ApiRequestError ? (e.body?.message ?? e.message) : String(e),
        }),
      );
    }
  }

  const text = (key: keyof Form, label: Parameters<typeof t>[0], type = "text") => (
    <div className="field">
      <label htmlFor={`group-${key}`}>{t(label)}</label>
      <input
        id={`group-${key}`}
        type={type}
        value={String(form[key])}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)}
      />
    </div>
  );

  return (
    <form className="stack" onSubmit={save}>
      <div className="row">
        <button type="button" className="link-button" onClick={onClose}>
          ← {t("admin.groups.back")}
        </button>
      </div>
      <h2>{group.name}</h2>
      <p className="note">{t("admin.groups.followers", { count: group.followers })}</p>
      {message ? <p role="status">{message}</p> : null}
      <div className="grid-3">
        {text("name", "admin.groups.name")}
        {text("aka", "admin.groups.aka")}
        <div className="field">
          <label htmlFor="group-generation">{t("admin.groups.generation")}</label>
          <select
            id="group-generation"
            value={form.generation}
            onChange={(e) => set({ generation: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5].map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        {text("agency", "admin.groups.agency")}
        {text("debutDate", "admin.groups.debut", "date")}
        {text("fandom", "admin.groups.fandom")}
        {text("colors", "admin.groups.colors")}
        {text("lightstick", "admin.groups.lightstick")}
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="group-description-bg">{t("admin.groups.descriptionBg")}</label>
          <textarea
            id="group-description-bg"
            rows={5}
            value={form.descriptionBg}
            onChange={(e) => set({ descriptionBg: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="group-description-en">{t("admin.groups.descriptionEn")}</label>
          <textarea
            id="group-description-en"
            rows={5}
            value={form.descriptionEn}
            onChange={(e) => set({ descriptionEn: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="group-members">{t("admin.groups.members")}</label>
          <textarea
            id="group-members"
            rows={6}
            value={form.members}
            onChange={(e) => set({ members: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="group-links">{t("admin.groups.links")}</label>
          <textarea
            id="group-links"
            rows={6}
            value={form.links}
            onChange={(e) => set({ links: e.target.value })}
          />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={form.checked} onChange={(e) => set({ checked: e.target.checked })} />
        <span>{t("admin.groups.checked")}</span>
      </label>
      <div className="row">
        <button type="submit" className="btn">
          {t("admin.groups.save")}
        </button>
      </div>
      <ReviewPanel
        review={group.review}
        live={!group.editorialCheck}
        busy={busy}
        onReturn={(note) => review(() => api.returnGroup(id, note), t("admin.review.returnedMsg"))}
        onFixed={() => void review(() => api.groupFixed(id), t("admin.review.fixedMsg"))}
      />
    </form>
  );
}
