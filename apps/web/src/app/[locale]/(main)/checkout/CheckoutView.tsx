"use client";

import type { Account, Address, Cart, DeliveryAddress, ShippingCountry } from "@kummie/contracts";
import { formatMoney, KUMMIES_REDEEM_CENTS, KUMMIES_REDEEM_COST } from "@kummie/core";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Field } from "@/components/Field";
import { CartThumb } from "@/components/CartThumb";
import { InvoiceFields, useInvoice, type InvoiceKind } from "@/components/InvoiceFields";
import { accountApi, codeOf, commonErrorKey, statusOf } from "@/lib/account";
import { useLocale, useT } from "@/lib/locale";
import { href } from "@/lib/paths";
import { catalogueApi, shopApi, useCart } from "@/lib/shop";
import { CartTotals } from "../cart/CartView";

const EMPTY: DeliveryAddress = {
  name: "",
  line1: "",
  line2: null,
  city: "",
  postcode: "",
  country: "BG",
  phone: "",
};

type InvoiceChoice = "none" | InvoiceKind;

/**
 * Checkout: contact, delivery address, optional invoice (A14), the withdrawal information and terms
 * before payment, all totals visible; then the provider's payment page (card data never touches us).
 */
export function CheckoutView() {
  const t = useT();
  const locale = useLocale();
  const { cart, setCart, refresh } = useCart();
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  // Go-live gate: test payments before launch, real ones after, nothing while closed.
  const [salesMode, setSalesMode] = useState<"test" | "live" | "closed">("test");
  const [saved, setSaved] = useState<Address[]>([]);
  const [choice, setChoice] = useState<string>("new");
  const [email, setEmail] = useState("");
  const [draft, setAddress] = useState<DeliveryAddress>(EMPTY);
  // The country picked in the cart stays until another one (or a saved address) is picked here.
  const [countryPicked, setCountryPicked] = useState(false);
  const address = countryPicked ? draft : { ...draft, country: cart?.country ?? draft.country };
  const [saveAddress, setSaveAddress] = useState(true);
  const [invoiceKind, setInvoiceKind] = useState<InvoiceChoice>("none");
  const invoice = useInvoice(invoiceKind === "person" ? "person" : "company", address.country, !!account);
  const [saveInvoice, setSaveInvoice] = useState(false);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Kummies (D-075): blocks of 100 chosen here; the totals are previewed by the API.
  const [blocks, setBlocks] = useState(0);
  const [preview, setPreview] = useState<Cart | null>(null);

  useEffect(() => {
    catalogueApi.traderInfo().then(
      (info) => setSalesMode(info.salesMode),
      () => undefined,
    );
  }, []);

  useEffect(() => {
    accountApi.me().then(
      (me) => {
        setAccount(me);
        accountApi.addresses().then(
          ({ items }) => {
            setSaved(items);
            const preferred = items.find((a) => a.isDefault) ?? items[0];
            if (preferred) {
              setChoice(preferred.id);
              setCountryPicked(true);
              const { id: _id, isDefault: _d, ...rest } = preferred;
              setAddress(rest);
            }
          },
          () => undefined,
        );
      },
      () => setAccount(null),
    );
  }, []);

  useEffect(() => {
    if (!cart || blocks === 0) return;
    shopApi.cart(blocks).then(setPreview, () => undefined);
  }, [blocks, cart]);

  // The quote follows the delivery country (VAT and delivery fee).
  useEffect(() => {
    if (cart && cart.country !== address.country) {
      shopApi.setCountry(address.country).then(setCart, () => undefined);
    }
  }, [address.country, cart, setCart]);

  if (!cart || account === undefined) return <p role="status">…</p>;
  if (cart.lines.length === 0) {
    return (
      <p>
        {t("shop.emptyCartCheckout")} <Link href={href(locale, "/shop")}>{t("shop")}</Link>
      </p>
    );
  }

  // The totals with the chosen Kummies (once the preview for the current cart has arrived).
  const shown =
    blocks > 0 && preview && preview.country === cart.country && preview.kummies?.blocks === blocks
      ? preview
      : cart;

  const set = (key: keyof DeliveryAddress, value: string) =>
    setAddress({ ...address, [key]: key === "line2" ? value || null : value });

  function pickSaved(id: string) {
    setChoice(id);
    setCountryPicked(true);
    const found = saved.find((a) => a.id === id);
    if (found) {
      const { id: _id, isDefault: _d, ...rest } = found;
      setAddress(rest);
    } else {
      setAddress({ ...EMPTY, country: address.country });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!accept) return;
    if (invoiceKind !== "none" && invoice.problem) {
      setError(t(invoice.problem));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await shopApi.checkout({
        ...(account ? {} : { email }),
        locale,
        address,
        invoice: invoiceKind === "none" ? null : invoice.request(),
        acceptTerms: true,
        saveAddress: !!account && choice === "new" && saveAddress,
        saveInvoice: !!account && invoiceKind !== "none" && saveInvoice,
        kummiesBlocks: account ? blocks : 0,
      });
      window.location.assign(result.redirectUrl);
    } catch (e) {
      const code = codeOf(e);
      if (code === "drop_sold_out") {
        setError(t("clubDrop.soldOutCheckout"));
        await refresh();
      } else if (code === "exchange_not_possible") {
        setError(t("exchange.problem.min_order"));
        await refresh();
      } else if (code === "promo_invalid") {
        setError(t("promo.invalidCheckout"));
        await refresh();
      } else if (code === "kummies_not_available") {
        setBlocks(0);
        setError(t("shop.cartChanged"));
        await refresh();
      } else if (code === "cart_changed" || code === "empty_cart") {
        setError(t("shop.cartChanged"));
        await refresh();
      } else if (statusOf(e) === 503) setError(t("shop.salesClosed"));
      else if (statusOf(e) === 502) setError(t("shop.paymentUnavailable"));
      else if (statusOf(e) === 400) setError(t("required"));
      else setError(t(commonErrorKey(e)));
      setBusy(false);
    }
  }

  const lines = (
    <ul className="mini-lines">
      {cart.lines.map((l) => (
        <li key={l.variantId}>
          <CartThumb line={l} locale={locale} />
          <span>
            {l.qty} × {l.title} ({l.version})
          </span>
          <strong>{formatMoney(l.lineTotalCents, locale)}</strong>
        </li>
      ))}
    </ul>
  );

  return (
    <form className="checkout" onSubmit={submit}>
      {/* On a phone the order comes first, folded; the full summary with the button is below the form. */}
      <details className="peek">
        <summary>
          <span>{t("checkout.yourOrder", { count: cart.count })}</span>
          <strong>{formatMoney(shown.quote.totalCents, locale)}</strong>
        </summary>
        {lines}
        <Link href={href(locale, "/cart")}>{t("checkout.change")}</Link>
      </details>
      <div>
        <section className="panel" aria-labelledby="co-1">
          <h2 className="h3 numbered" id="co-1">
            <span className="steps__n" aria-hidden="true">
              1
            </span>
            {t("checkout.contact")}
          </h2>
          {account ? (
            <p className="muted">
              {account.email} · {account.name}
            </p>
          ) : (
            <>
              <Field
                id="co-email"
                label={t("shop.contact")}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="muted">
                {t("shop.contactNote")} {t("checkout.haveAccount")}{" "}
                <Link href={href(locale, "/signin")}>{t("auth.signIn")}</Link>
              </p>
            </>
          )}
        </section>

        <section className="panel" aria-labelledby="co-2">
          <h2 className="h3 numbered" id="co-2">
            <span className="steps__n" aria-hidden="true">
              2
            </span>
            {t("shop.deliverTo")}
          </h2>
          {saved.length > 0 ? (
            <div className="field">
              <label htmlFor="co-saved">{t("shop.savedAddress")}</label>
              <select id="co-saved" value={choice} onChange={(e) => pickSaved(e.target.value)}>
                {saved.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}, {a.line1}, {a.city}
                  </option>
                ))}
                <option value="new">{t("shop.newAddress")}</option>
              </select>
            </div>
          ) : null}
          <Field
            id="co-name"
            label={t("acct.recipient")}
            autoComplete="name"
            required
            value={address.name}
            onChange={(e) => set("name", e.target.value)}
          />
          <Field
            id="co-line1"
            label={t("acct.line1")}
            autoComplete="address-line1"
            required
            value={address.line1}
            onChange={(e) => set("line1", e.target.value)}
          />
          <Field
            id="co-line2"
            label={t("acct.line2")}
            autoComplete="address-line2"
            value={address.line2 ?? ""}
            onChange={(e) => set("line2", e.target.value)}
          />
          <div className="field-pair">
            <Field
              id="co-city"
              label={t("city")}
              autoComplete="address-level2"
              required
              value={address.city}
              onChange={(e) => set("city", e.target.value)}
            />
            <Field
              id="co-postcode"
              label={t("acct.postcode")}
              autoComplete="postal-code"
              inputMode="numeric"
              required
              minLength={3}
              maxLength={12}
              value={address.postcode}
              onChange={(e) => set("postcode", e.target.value)}
            />
          </div>
          <div className="field-pair">
            <div className="field">
              <label htmlFor="co-country">{t("country")}</label>
              <select
                id="co-country"
                value={address.country}
                onChange={(e) => {
                  setCountryPicked(true);
                  setAddress({ ...address, country: e.target.value as ShippingCountry });
                }}
              >
                {cart.markets.map((c) => (
                  <option key={c} value={c}>
                    {t(`country.${c}`)}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="co-phone"
              label={t("acct.phone")}
              type="tel"
              autoComplete="tel"
              required
              value={address.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </div>
          {account && choice === "new" ? (
            <label className="check">
              <input
                type="checkbox"
                checked={saveAddress}
                onChange={(e) => setSaveAddress(e.target.checked)}
              />
              {t("shop.saveAddress")}
            </label>
          ) : null}
          {/* One method at launch; office and locker come with the courier (D7). */}
          <p className="method">
            <strong>{t("checkout.method")}</strong>
            <span>
              {t("checkout.courier")} ·{" "}
              {shown.quote.shippingCents === 0
                ? t("shippingFree")
                : formatMoney(shown.quote.shippingCents, locale)}
            </span>
          </p>
        </section>

        <section className="panel" role="group" aria-labelledby="co-3">
          <h2 className="h3 numbered" id="co-3">
            <span className="steps__n" aria-hidden="true">
              3
            </span>
            {t("shop.invoice")}
          </h2>
          {(["none", "person", "company"] as const).map((kind) => (
            <label key={kind} className="check">
              <input
                type="radio"
                name="invoice"
                checked={invoiceKind === kind}
                onChange={() => setInvoiceKind(kind)}
              />
              {t(
                kind === "none"
                  ? "shop.noInvoice"
                  : kind === "person"
                    ? "shop.invoicePerson"
                    : "shop.invoiceCompany",
              )}
            </label>
          ))}
          {invoiceKind !== "none" ? <InvoiceFields invoice={invoice} /> : null}
          {account && invoiceKind !== "none" ? (
            <label className="check">
              <input
                type="checkbox"
                checked={saveInvoice}
                onChange={(e) => setSaveInvoice(e.target.checked)}
              />
              {t("checkout.saveInvoice")}
            </label>
          ) : null}
        </section>
      </div>

      <div className="summary">
        <div className="summary__head">
          <h2 className="h3">{t("checkout.yourOrder", { count: cart.count })}</h2>
          <Link href={href(locale, "/cart")}>{t("checkout.change")}</Link>
        </div>
        {lines}
        {account && cart.kummies && cart.kummies.maxBlocks > 0 ? (
          <label className="field">
            <span>{t("checkout.kummies")}</span>
            <span className="muted">{t("checkout.kummiesHave", { count: cart.kummies.balance })}</span>
            <select value={blocks} onChange={(e) => setBlocks(Number(e.target.value))}>
              <option value={0}>{t("checkout.kummiesNone")}</option>
              {Array.from({ length: cart.kummies.maxBlocks }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {t("checkout.kummiesBlocks", {
                    kummies: n * KUMMIES_REDEEM_COST,
                    amount: formatMoney(n * (cart.kummies?.blockCents ?? KUMMIES_REDEEM_CENTS), locale),
                  })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <CartTotals cart={shown} signedIn={!!account} />
        <p className="notice">{t("shop.withdrawalInfo")}</p>
        <label className="check">
          <input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          <span>
            {t("auth.acceptTerms")} <Link href={href(locale, "/legal/terms")}>{t("terms")}</Link> ·{" "}
            <Link href={href(locale, "/legal/withdrawal")}>{t("withdrawal")}</Link>
          </span>
        </label>
        {error ? (
          <p className="notice" role="alert">
            {error}
          </p>
        ) : null}
        {salesMode === "closed" ? <p className="notice">{t("shop.salesClosed")}</p> : null}
        <button
          className="btn btn--block"
          type="submit"
          disabled={busy || salesMode === "closed" || !!shown.exchange.problem}
        >
          {t("shop.pay", { total: formatMoney(shown.quote.totalCents, locale) })}
        </button>
        <p className="muted">{t("shop.payNote")}</p>
        {salesMode === "test" ? <p className="muted">{t("shop.testMode")}</p> : null}
      </div>
    </form>
  );
}
