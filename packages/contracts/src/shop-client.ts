import type { z } from "zod";
import { ApiRequestError, type FetchLike } from "./client";
import { ClubDropView } from "./club";
import { ParentView, TombolaPage } from "./tombola";
import { PollList, PollView } from "./interactive";
import type { ShippingCountry } from "./account";
import type { ComplaintRequest } from "./complaints";
import type { RatingRequest } from "./ratings";
import type { ReturnRequest } from "./returns";
import {
  Cart,
  CheckoutResponse,
  OrderDetail,
  OrderList,
  PayResponse,
  type CartLineUpdate,
  type CheckoutRequest,
  type InvoiceRequest,
} from "./shop";

/**
 * Cart, checkout and orders for the web shop (browser). Uses the cart / session cookies on the API
 * host (credentials: "include"). Guests open their order with the key from checkout or the e-mail.
 */
export function createShopClient({
  baseUrl,
  fetch: fetchImpl = fetch,
  homeCountry = () => "BG",
}: {
  baseUrl: string;
  /** Delivery country of a cart that does not exist yet; the customer's own choice always wins. */
  homeCountry?: () => ShippingCountry;
  fetch?: FetchLike;
}) {
  const base = baseUrl.replace(/\/$/, "");

  async function call<T extends z.ZodType>(
    method: "GET" | "POST" | "PUT",
    path: string,
    schema: T,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<z.output<T>> {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const err = json as { error?: string; message?: string } | null;
      throw new ApiRequestError(
        response.status,
        err?.error ? { error: err.error, message: err.message ?? err.error, ...(json as object) } : null,
      );
    }
    return schema.parse(json);
  }

  const home = (query: Record<string, string> = {}) => {
    const country = homeCountry();
    const params = new URLSearchParams({ ...query, ...(country === "BG" ? {} : { country }) });
    return params.size > 0 ? `?${params}` : "";
  };
  const keyHeader = (key?: string | null): Record<string, string> => (key ? { "x-order-key": key } : {});

  return {
    /** `kummiesBlocks`: preview the totals with that many blocks of 100 Kummies (D-075). */
    cart: (kummiesBlocks = 0) =>
      call("GET", `/cart${home(kummiesBlocks > 0 ? { kummies: String(kummiesBlocks) } : {})}`, Cart),
    setLine: (update: CartLineUpdate) => call("PUT", `/cart/lines${home()}`, Cart, update),
    setCountry: (country: "BG" | "RO" | "GR") => call("PUT", "/cart/country", Cart, { country }),
    applyPromo: (code: string) => call("PUT", "/cart/promo", Cart, { code }),
    removePromo: () => call("POST", "/cart/promo/remove", Cart, {}),
    checkout: (input: CheckoutRequest) => call("POST", "/checkout", CheckoutResponse, input),
    order: (id: string, key?: string | null) =>
      call("GET", `/orders/${id}`, OrderDetail, undefined, keyHeader(key)),
    payAgain: (id: string, key?: string | null) =>
      call("POST", `/orders/${id}/pay`, PayResponse, {}, keyHeader(key)),
    myOrders: () => call("GET", "/account/orders", OrderList),
    /** The page behind a Club Drop link, and opening it for this cart (members, D-080). */
    clubDrop: (token: string) => call("GET", `/club-drops/${encodeURIComponent(token)}`, ClubDropView),
    enterClubDrop: (token: string) =>
      call("POST", `/club-drops/${encodeURIComponent(token)}/enter${home()}`, Cart, {}),
    /** Magazine polls (with the member's own vote state); voting is for members (D-088). */
    polls: (locale: string) => call("GET", `/polls?locale=${encodeURIComponent(locale)}`, PollList),
    poll: (id: string, locale: string) =>
      call("GET", `/polls/${encodeURIComponent(id)}?locale=${encodeURIComponent(locale)}`, PollView),
    votePoll: (id: string, locale: string, option: number) =>
      call("POST", `/polls/${encodeURIComponent(id)}/vote?locale=${encodeURIComponent(locale)}`, PollView, {
        option,
      }),
    tombola: (locale: string) => call("GET", `/tombola?locale=${encodeURIComponent(locale)}`, TombolaPage),
    enterTombola: (id: string, locale: string, rulesVersion: string) =>
      call("POST", `/tombola/${id}/enter?locale=${encodeURIComponent(locale)}`, TombolaPage, {
        rulesVersion,
        acceptRules: true,
      }),
    withdrawTombola: (id: string, locale: string) =>
      call("POST", `/tombola/${id}/withdraw?locale=${encodeURIComponent(locale)}`, TombolaPage, {}),
    askParent: (id: string, locale: string, email: string) =>
      call("POST", `/tombola/${id}/parent?locale=${encodeURIComponent(locale)}`, TombolaPage, { email }),
    parentView: (token: string) => call("POST", "/tombola/parent/view", ParentView, { token }),
    parentConfirm: (token: string, name: string) =>
      call("POST", "/tombola/parent/confirm", ParentView, { token, name, declaration: true }),
    parentWithdraw: (token: string) => call("POST", "/tombola/parent/withdraw", ParentView, { token }),
    parentPrize: (token: string) => call("POST", "/tombola/parent/prize", ParentView, { token }),
    /** A sales document as PDF (guests send their order key as a header, never in the URL). */
    documentPdf: async (orderId: string, documentId: string, key?: string | null): Promise<Blob> => {
      const response = await fetchImpl(`${base}/orders/${orderId}/documents/${documentId}`, {
        credentials: "include",
        headers: keyHeader(key),
      });
      if (!response.ok) throw new ApiRequestError(response.status, null);
      return response.blob();
    },
    /** Cancels before the order is batched; a paid order is refunded in full (A10, D-032). */
    cancelOrder: (id: string, key?: string | null) =>
      call("POST", `/orders/${id}/cancel`, OrderDetail, {}, keyHeader(key)),
    /** "Поискай фактура" after the payment, until `invoiceRequestUntil` (D-067). */
    requestInvoice: (id: string, request: InvoiceRequest, key?: string | null) =>
      call("POST", `/orders/${id}/invoice`, OrderDetail, request, keyHeader(key)),
    /** "Подай рекламация": registered at once with a number and a one-month deadline (D-069). */
    /** "Откажи се" within 14 days of delivery: registered with a return number (D-070). */
    requestReturn: (id: string, request: ReturnRequest, key?: string | null) =>
      call("POST", `/orders/${id}/returns`, OrderDetail, request, keyHeader(key)),
    /** Rates a delivered order (1–5 stars); changeable for 30 days after delivery (D-072). */
    rateOrder: (id: string, rating: RatingRequest, key?: string | null) =>
      call("POST", `/orders/${id}/rating`, OrderDetail, rating, keyHeader(key)),
    fileComplaint: (id: string, request: ComplaintRequest, key?: string | null) =>
      call("POST", `/orders/${id}/complaints`, OrderDetail, request, keyHeader(key)),
  };
}

export type ShopClient = ReturnType<typeof createShopClient>;
