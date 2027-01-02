"use client";

import { useState, type ReactNode } from "react";
import { useT } from "@/lib/locale";

export type FilterItem = {
  id: string;
  tour: string;
  country: string;
  groupId: string;
  groupName: string;
  /** "2027-02" and its name. */
  month: string;
  monthName: string;
  onSale: boolean;
  row: ReactNode;
};

/** All dates with the filters; the rows come ready from the server and read fine without scripts. */
export function ConcertFilter({
  items,
  countries,
}: {
  items: readonly FilterItem[];
  countries: readonly { code: string; name: string }[];
}) {
  const t = useT();
  const [country, setCountry] = useState("");
  const [group, setGroup] = useState("");
  const [month, setMonth] = useState("");
  const [onSale, setOnSale] = useState(false);
  const shown = items.filter(
    (i) =>
      (!country || i.country === country) &&
      (!group || i.groupId === group) &&
      (!month || i.month === month) &&
      (!onSale || i.onSale),
  );
  const groups = new Map(items.map((i) => [i.groupId, i.groupName]));
  const months = new Map(items.map((i) => [i.month, i.monthName]));
  const select = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: Map<string, string>,
  ) => (
    <label className="select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("concert.filter.all")}</option>
        {[...options].map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <div className="filters" role="group" aria-label={t("concert.filter.country")}>
        {[{ code: "", name: t("concert.allEurope") }, ...countries].map(({ code, name }) => (
          <button
            key={code}
            type="button"
            className="chip"
            aria-pressed={country === code}
            onClick={() => setCountry(code)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="concert-filters">
        {select(t("concert.filter.group"), group, setGroup, groups)}
        {select(t("concert.filter.month"), month, setMonth, months)}
        <label className="check">
          <input type="checkbox" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} />
          {t("concert.filter.onSale")}
        </label>
      </div>
      <p className="muted" role="status">
        {shown.length
          ? t("concert.results", { dates: shown.length, tours: new Set(shown.map((i) => i.tour)).size })
          : t("concert.noneHere")}
      </p>
      {[...months].map(([id, name]) => {
        const rows = shown.filter((i) => i.month === id);
        return rows.length ? (
          <section key={id}>
            <h3 className="label concerts__month">{name}</h3>
            <ul className="concerts">
              {rows.map((i) => (
                <li key={i.id}>{i.row}</li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}
