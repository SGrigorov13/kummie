import { exchangeKummies, formatBgn, formatMoney, SHOW_BGN, type Locale } from "@kummie/core";
import { t } from "@kummie/i18n";

/**
 * Consumer price incl. VAT — the same in every country (D-025), so it needs no client state and
 * renders identically on the server and in the browser.
 */
export function Price({
  cents,
  locale,
  qty = 1,
  large = false,
  kummiesOnly = false,
  from = false,
  note,
}: {
  cents: number;
  locale: Locale;
  qty?: number;
  large?: boolean;
  /** Exclusive Exchange: shown in Kummies, bought only with Kummies (D-080). */
  kummiesOnly?: boolean;
  /** Versions differ in price: this is the lowest one. */
  from?: boolean;
  /** A word after "с ДДС", such as "Предзаказ". */
  note?: string | undefined;
}) {
  const amount = cents * qty;
  const price = kummiesOnly
    ? t(locale, "exchange.price", { kummies: exchangeKummies(cents) * qty })
    : formatMoney(amount, locale);
  const shown = from ? t(locale, "price.from", { price }) : price;
  if (kummiesOnly) {
    return (
      <p className={large ? "price price--large" : "price"}>
        <strong>{shown}</strong>
        <span>{t(locale, "exchange.membersOnly", { value: formatMoney(amount, locale) })}</span>
      </p>
    );
  }
  return (
    <p className={large ? "price price--large" : "price"}>
      <strong>{shown}</strong>
      <span>
        {SHOW_BGN ? `${formatBgn(amount, locale)} · ` : ""}
        {t(locale, "vat")}
        {note ? ` · ${note}` : ""}
      </span>
    </p>
  );
}
