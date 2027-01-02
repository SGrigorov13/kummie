"use client";

import {
  type InvoiceRequest,
  type SavedInvoiceKey,
  type SavedInvoices,
  type ShippingCountry,
} from "@kummie/contracts";
import { invoiceCountryFor, isValidCui, isValidRoVatNumber, normalizeCui } from "@kummie/core";
import type { MessageKey } from "@kummie/i18n";
import { useEffect, useState } from "react";
import { accountApi } from "@/lib/account";
import { useT } from "@/lib/locale";
import { Field } from "./Field";

export type InvoiceKind = "person" | "company";
type InvoiceDraft = {
  name: string;
  address: string;
  eik: string;
  cui: string;
  regCom: string;
  vatNumber: string;
};
const EMPTY: InvoiceDraft = { name: "", address: "", eik: "", cui: "", regCom: "", vatNumber: "" };

function toDraft(saved: InvoiceRequest | null | undefined): InvoiceDraft {
  if (!saved) return EMPTY;
  const { name, address } = saved;
  if (saved.kind === "person") return { ...EMPTY, name, address };
  const vatNumber = saved.vatNumber ?? "";
  return saved.country === "RO"
    ? { ...EMPTY, name, address, vatNumber, cui: saved.cui, regCom: saved.regCom ?? "" }
    : { ...EMPTY, name, address, vatNumber, eik: saved.eik };
}

/** The request sent to the API (A14, MSG-010): a person without ЕГН, or a Bulgarian or Romanian company. */
function toRequest(key: SavedInvoiceKey, draft: InvoiceDraft): InvoiceRequest {
  const { name, address } = draft;
  const vat = draft.vatNumber.replace(/\s/g, "").toUpperCase();
  if (key === "person") return { kind: "person", name, address };
  if (key === "RO")
    return {
      kind: "company",
      country: "RO",
      name,
      address,
      cui: normalizeCui(draft.cui),
      regCom: draft.regCom.trim() || null,
      vatNumber: vat ? `RO${normalizeCui(vat)}` : null,
    };
  return { kind: "company", country: "BG", name, address, eik: draft.eik.trim(), vatNumber: vat || null };
}

/**
 * What the customer types for the invoice. The company fields follow the delivery country, and each
 * of the three kinds keeps its own text; for members it starts from what the profile remembers.
 */
export function useInvoice(kind: InvoiceKind, country: ShippingCountry, signedIn: boolean) {
  const key: SavedInvoiceKey = kind === "person" ? "person" : invoiceCountryFor(country);
  const [saved, setSaved] = useState<SavedInvoices | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<SavedInvoiceKey, InvoiceDraft>>>({});
  useEffect(() => {
    if (signedIn) accountApi.savedInvoices().then(setSaved, () => undefined);
  }, [signedIn]);
  const draft = drafts[key] ?? toDraft(saved?.[key]);
  const problem: MessageKey | null =
    key !== "RO"
      ? null
      : !isValidCui(normalizeCui(draft.cui))
        ? "shop.cuiProblem"
        : draft.vatNumber.trim() && !isValidRoVatNumber(`RO${normalizeCui(draft.vatNumber)}`)
          ? "shop.vatProblem"
          : null;
  return {
    key,
    draft,
    setDraft: (next: InvoiceDraft) => setDrafts({ ...drafts, [key]: next }),
    request: () => toRequest(key, draft),
    /** What is wrong with the Romanian numbers; the browser checks the other fields itself. */
    problem,
  };
}

/** Name and address, plus the company's numbers — at checkout and after the sale. */
export function InvoiceFields({
  invoice: { key, draft, setDraft, problem },
  idPrefix = "inv",
}: {
  invoice: ReturnType<typeof useInvoice>;
  idPrefix?: string;
}) {
  const t = useT();
  // The CUI is judged once it has been left, not while it is being typed.
  const [left, setLeft] = useState(false);
  const field = (name: keyof InvoiceDraft) => ({
    id: `${idPrefix}-${name}`,
    value: draft[name],
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [name]: e.target.value }),
  });
  return (
    <>
      <Field {...field("name")} label={t("shop.invoiceName")} required maxLength={120} />
      <Field {...field("address")} label={t("shop.invoiceAddress")} required minLength={3} maxLength={300} />
      {key === "BG" ? (
        <>
          <Field
            {...field("eik")}
            label={t("shop.eik")}
            required
            inputMode="numeric"
            pattern="\d{9}|\d{13}"
          />
          <Field {...field("vatNumber")} label={t("shop.vatNumber")} pattern="BG\d{9,10}" />
        </>
      ) : null}
      {key === "RO" ? (
        <>
          <Field
            {...field("cui")}
            label={t("shop.cui")}
            required
            maxLength={20}
            onBlur={() => setLeft(true)}
            error={left && draft.cui && problem === "shop.cuiProblem" ? t(problem) : undefined}
          />
          <Field {...field("regCom")} label={t("shop.regCom")} minLength={3} maxLength={40} />
          <Field
            {...field("vatNumber")}
            label={t("shop.vatNumberRo")}
            maxLength={20}
            error={problem === "shop.vatProblem" ? t(problem) : undefined}
          />
        </>
      ) : null}
    </>
  );
}

/** "Exemplu SRL, CUI 14399840, J40/1234/2020, RO14399840, Str. …" on one line. */
export function InvoiceText({ invoice }: { invoice: InvoiceRequest }) {
  const t = useT();
  const numbers =
    invoice.kind === "person"
      ? []
      : invoice.country === "RO"
        ? [`CUI ${invoice.cui}`, invoice.regCom, invoice.vatNumber]
        : [`${t("shop.eik")} ${invoice.eik}`, invoice.vatNumber];
  return <>{[invoice.name, ...numbers, invoice.address].filter(Boolean).join(", ")}</>;
}
