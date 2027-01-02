"use client";

import type { Category, Group, ProductSort } from "@kummie/contracts";
import { GENERATIONS } from "@kummie/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CloseIcon } from "@/components/Icons";
import { Sheet } from "@/components/Sheet";
import { useLocale, useT } from "@/lib/locale";

const SORTS: readonly ProductSort[] = ["new", "price_asc", "price_desc"];

/**
 * Shop filters: taxonomy category → subcategory, group, generation, in stock, limited, and the order.
 * They only change the URL; the server renders the matching products. Search comes from the header
 * (`?q=`). On a phone everything but the categories is in a panel behind one button.
 */
export function ShopFilters({
  categories,
  groups,
  hasLimited,
}: {
  categories: Category[];
  /** Groups with a published product. */
  groups: Group[];
  /** "Лимитирани" is offered only when a product really is limited. */
  hasLimited: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);

  const value = (key: string) => params.get(key) ?? "";
  const cat = value("cat");
  const q = value("q");

  function setParam(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, v] of Object.entries(changes)) {
      if (v) next.set(key, v);
      else next.delete(key);
    }
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const subcategories = categories.find((category) => category.id === cat)?.subcategories ?? [];
  const active = ["sub", "group", "gen", "inStock", "limited", "sort"].filter((key) => value(key)).length;

  const select = (
    key: string,
    label: string,
    options: readonly { id: string; name: string }[],
    all = true,
  ) => (
    <label className="select">
      <span>{label}</span>
      <select value={value(key)} onChange={(e) => setParam({ [key]: e.target.value || undefined })}>
        {all ? <option value="">{t("all")}</option> : null}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  const check = (key: string, label: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={value(key) === "1"}
        onChange={(e) => setParam({ [key]: e.target.checked ? "1" : undefined })}
      />
      {label}
    </label>
  );

  const controls = (
    <>
      {cat && subcategories.length > 0
        ? select(
            "sub",
            t("subcategory"),
            subcategories.map((s) => ({ id: s.id, name: s[locale] })),
          )
        : null}
      {groups.length > 0 ? select("group", t("group"), groups) : null}
      {select(
        "gen",
        t("gen"),
        GENERATIONS.map((n) => ({ id: String(n), name: t("genN", { n }) })),
      )}
      {select(
        "sort",
        t("shop.sort"),
        // The default order has no value in the address.
        SORTS.map((s) => ({ id: s === "new" ? "" : s, name: t(`shop.sort.${s}`) })),
        false,
      )}
      {check("inStock", t("shop.inStock"))}
      {hasLimited || value("limited") ? check("limited", t("limited")) : null}
    </>
  );

  return (
    <>
      {q ? (
        <p>
          {t("shop.searchFor", { q })}{" "}
          <button type="button" className="link-button" onClick={() => setParam({ q: undefined })}>
            {t("shop.clearSearch")}
          </button>
        </p>
      ) : null}
      <div className="filters" role="group" aria-label={t("category")}>
        <button
          type="button"
          className="chip"
          aria-pressed={!cat}
          onClick={() => setParam({ cat: undefined, sub: undefined })}
        >
          {t("all")}
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className="chip"
            aria-pressed={cat === category.id}
            onClick={() => setParam({ cat: category.id, sub: undefined })}
          >
            {category[locale]}
          </button>
        ))}
      </div>
      <div className="filters filters--selects">{controls}</div>
      <button
        type="button"
        className="btn btn--secondary btn--block filters__open"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {t("shop.filters")}
        {active > 0 ? ` (${active})` : ""}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={t("shop.filters")} className="sheet--bottom">
        <div className="sheet__head">
          <p className="h3">{t("shop.filters")}</p>
          <button type="button" className="icon-btn" aria-label={t("close")} onClick={() => setOpen(false)}>
            <CloseIcon />
          </button>
        </div>
        <div className="filters__panel">{controls}</div>
        <button type="button" className="btn btn--block" onClick={() => setOpen(false)}>
          {t("shop.showResults")}
        </button>
      </Sheet>
    </>
  );
}
