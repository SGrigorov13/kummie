import type { z } from "zod";
import type { Localized } from "./catalogue";
import {
  AdminImageList,
  AdminProduct,
  AdminProductList,
  CompanySettings,
  LoginResponse,
  NumberingList,
  OkResponse,
  ProductImportReport,
  SalesReadiness,
  Staff,
  type DocumentSeries,
  type NumberingRangeInput,
  type ProductInput,
} from "./admin";
import { CategoryList, GroupList } from "./catalogue";
import { ApiRequestError, type FetchLike } from "./client";
import { AdminReferrerList } from "./account";
import { AdminHome, type HomeSettingsInput } from "./home";
import { AdminClubDropList, type ClubDropInput, type ClubDropItemInput } from "./club";
import { AdminTombolaList, type TombolaInput } from "./tombola";
import { AdminPromoCodeList, type PromoCodeInput, type PromoCodeUpdate } from "./promo";
import { AdminArticle, AdminArticleList, type ArticleInput } from "./article";
import {
  AdminPoll,
  AdminPollList,
  AdminQuiz,
  AdminQuizList,
  type PollInput,
  type QuizInput,
} from "./interactive";
import {
  AdminComeback,
  AdminComebackList,
  AdminGroup,
  AdminGroupList,
  type ComebackInput,
  type GroupInput,
} from "./groups";
import { AdminTour, AdminTourList, type TourInput } from "./concerts";
import { ComplaintList, type ComplaintResolution, type StaffComplaintInput } from "./complaints";
import { RatingList, type RatingHandledInput } from "./ratings";
import { ReturnList, type ReturnDecisionInput } from "./returns";
import {
  AdminDelivery,
  AdminDeliveryList,
  BatchDetail,
  BatchList,
  MarginReport,
  HandOverResult,
  OfferImportResult,
  PackingSlip,
  OperationsRun,
  OperationsSettings,
  PackQueue,
  ScanResult,
  ShortageList,
  Supplier,
  SupplierList,
  SupplierOfferList,
  type BatchCosts,
  type DamageInput,
  type DeliveryFilter,
  type HubAddress,
  type PackInput,
  type SupplierOfferInput,
} from "./operations";
import { AdminOrder, AdminOrderList, type InvoiceRequest, type OrderStatusChange } from "./shop";

/**
 * Client for the staff API. Uses the HTTP-only session cookie (credentials: "include"); every
 * request is JSON, which forces a CORS preflight and keeps form-based CSRF out.
 */
export function createAdminClient({
  baseUrl,
  fetch: fetchImpl = fetch,
}: {
  baseUrl: string;
  fetch?: FetchLike;
}) {
  const base = baseUrl.replace(/\/$/, "");

  async function call<T extends z.ZodType>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    schema: T,
    body?: unknown,
  ): Promise<z.output<T>> {
    // A photo goes as its own bytes with its image type (still not sendable by a form: preflight).
    const file = body instanceof Blob ? body : null;
    const response = await fetchImpl(`${base}${path}`, {
      method,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...(file
          ? { "content-type": file.type || "application/octet-stream" }
          : body === undefined
            ? {}
            : { "content-type": "application/json" }),
      },
      body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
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

  return {
    login: (email: string, password: string) =>
      call("POST", "/admin-api/auth/login", LoginResponse, { email, password }),
    verifyTotp: (challenge: string, code: string) =>
      call("POST", "/admin-api/auth/totp", Staff, { challenge, code }),
    enrollTotp: (challenge: string, code: string) =>
      call("POST", "/admin-api/auth/enroll", Staff, { challenge, code }),
    logout: () => call("POST", "/admin-api/auth/logout", OkResponse, {}),
    me: () => call("GET", "/admin-api/me", Staff),
    getCompany: () => call("GET", "/admin-api/settings/company", CompanySettings),
    saveCompany: (settings: CompanySettings) =>
      call("PUT", "/admin-api/settings/company", CompanySettings, settings),
    /** Numbering ranges of the documents (D-067); a range is locked after its first document. */
    getNumbering: () => call("GET", "/admin-api/settings/numbering", NumberingList),
    saveNumbering: (series: DocumentSeries, range: NumberingRangeInput) =>
      call("PUT", `/admin-api/settings/numbering/${series}`, NumberingList, range),
    listProducts: (q?: string) =>
      call("GET", `/admin-api/products${q ? `?q=${encodeURIComponent(q)}` : ""}`, AdminProductList),
    getProduct: (id: string) => call("GET", `/admin-api/products/${id}`, AdminProduct),
    createProduct: (input: ProductInput) => call("POST", "/admin-api/products", AdminProduct, input),
    updateProduct: (id: string, input: ProductInput) =>
      call("PUT", `/admin-api/products/${id}`, AdminProduct, input),
    publishProduct: (id: string) => call("POST", `/admin-api/products/${id}/publish`, AdminProduct, {}),
    unpublishProduct: (id: string) => call("POST", `/admin-api/products/${id}/unpublish`, AdminProduct, {}),
    listOrders: (query: { status?: string; q?: string; page?: number } = {}) => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") params.set(k, String(v));
      const search = params.toString();
      return call("GET", `/admin-api/orders${search ? `?${search}` : ""}`, AdminOrderList);
    },
    getOrder: (id: string) => call("GET", `/admin-api/orders/${id}`, AdminOrder),
    changeOrderStatus: (id: string, change: OrderStatusChange) =>
      call("POST", `/admin-api/orders/${id}/status`, AdminOrder, change),
    clubDrops: () => call("GET", "/admin-api/club-drops", AdminClubDropList),
    createClubDrop: (input: ClubDropInput) => call("POST", "/admin-api/club-drops", AdminClubDropList, input),
    setClubDropItem: (id: string, item: ClubDropItemInput) =>
      call("PUT", `/admin-api/club-drops/${id}/items`, AdminClubDropList, item),
    removeClubDropItem: (id: string, sku: string) =>
      call("DELETE", `/admin-api/club-drops/${id}/items/${encodeURIComponent(sku)}`, AdminClubDropList),
    sendClubDrop: (id: string) => call("POST", `/admin-api/club-drops/${id}/send`, AdminClubDropList, {}),
    tombolas: () => call("GET", "/admin-api/tombolas", AdminTombolaList),
    articles: () => call("GET", "/admin-api/articles", AdminArticleList),
    polls: () => call("GET", "/admin-api/polls", AdminPollList),
    newPoll: (input: PollInput) => call("POST", "/admin-api/polls", AdminPoll, input),
    savePoll: (id: string, input: PollInput) => call("PUT", `/admin-api/polls/${id}`, AdminPoll, input),
    publishPoll: (id: string) => call("POST", `/admin-api/polls/${id}/publish`, AdminPoll, {}),
    unpublishPoll: (id: string) => call("POST", `/admin-api/polls/${id}/unpublish`, AdminPoll, {}),
    quizzes: () => call("GET", "/admin-api/quizzes", AdminQuizList),
    newQuiz: (input: QuizInput) => call("POST", "/admin-api/quizzes", AdminQuiz, input),
    saveQuiz: (id: string, input: QuizInput) => call("PUT", `/admin-api/quizzes/${id}`, AdminQuiz, input),
    publishQuiz: (id: string) => call("POST", `/admin-api/quizzes/${id}/publish`, AdminQuiz, {}),
    unpublishQuiz: (id: string) => call("POST", `/admin-api/quizzes/${id}/unpublish`, AdminQuiz, {}),
    groupsForStaff: () => call("GET", "/admin-api/groups", AdminGroupList),
    groupForStaff: (id: string) => call("GET", `/admin-api/groups/${encodeURIComponent(id)}`, AdminGroup),
    saveGroup: (id: string, input: GroupInput) =>
      call("PUT", `/admin-api/groups/${encodeURIComponent(id)}`, AdminGroup, input),
    comebacks: () => call("GET", "/admin-api/comebacks", AdminComebackList),
    newComeback: (input: ComebackInput) => call("POST", "/admin-api/comebacks", AdminComeback, input),
    saveComeback: (id: string, input: ComebackInput) =>
      call("PUT", `/admin-api/comebacks/${id}`, AdminComeback, input),
    publishComeback: (id: string) => call("POST", `/admin-api/comebacks/${id}/publish`, AdminComeback, {}),
    unpublishComeback: (id: string) =>
      call("POST", `/admin-api/comebacks/${id}/unpublish`, AdminComeback, {}),
    tours: () => call("GET", "/admin-api/tours", AdminTourList),
    newTour: (input: TourInput) => call("POST", "/admin-api/tours", AdminTour, input),
    saveTour: (id: string, input: TourInput) => call("PUT", `/admin-api/tours/${id}`, AdminTour, input),
    submitTour: (id: string) => call("POST", `/admin-api/tours/${id}/submit`, AdminTour, {}),
    publishTour: (id: string) => call("POST", `/admin-api/tours/${id}/publish`, AdminTour, {}),
    unpublishTour: (id: string) => call("POST", `/admin-api/tours/${id}/unpublish`, AdminTour, {}),
    returnTour: (id: string, note: string) =>
      call("POST", `/admin-api/tours/${id}/return`, AdminTour, { note }),
    article: (id: string) => call("GET", `/admin-api/articles/${id}`, AdminArticle),
    newArticle: (section: "magazine" | "teen") =>
      call("POST", "/admin-api/articles", AdminArticle, { section }),
    saveArticle: (id: string, input: ArticleInput) =>
      call("PUT", `/admin-api/articles/${id}`, AdminArticle, input),
    publishArticle: (id: string, publishAt: string | null) =>
      call("POST", `/admin-api/articles/${id}/publish`, AdminArticle, { publishAt }),
    returnArticle: (id: string, note: string) =>
      call("POST", `/admin-api/articles/${id}/return`, AdminArticle, { note }),
    articleFixed: (id: string) => call("POST", `/admin-api/articles/${id}/fixed`, AdminArticle, {}),
    returnGroup: (id: string, note: string) =>
      call("POST", `/admin-api/groups/${encodeURIComponent(id)}/return`, AdminGroup, { note }),
    groupFixed: (id: string) =>
      call("POST", `/admin-api/groups/${encodeURIComponent(id)}/fixed`, AdminGroup, {}),
    unpublishArticle: (id: string) => call("POST", `/admin-api/articles/${id}/unpublish`, AdminArticle, {}),
    uploadArticleImage: (id: string, file: Blob) =>
      call("POST", `/admin-api/articles/${id}/images`, AdminArticle, file),
    promoCodes: () => call("GET", "/admin-api/promo-codes", AdminPromoCodeList),
    createPromoCode: (input: PromoCodeInput) =>
      call("POST", "/admin-api/promo-codes", AdminPromoCodeList, input),
    updatePromoCode: (id: string, update: PromoCodeUpdate) =>
      call("PUT", `/admin-api/promo-codes/${id}`, AdminPromoCodeList, update),
    createTombola: (input: TombolaInput) => call("POST", "/admin-api/tombolas", AdminTombolaList, input),
    updateTombola: (id: string, input: TombolaInput) =>
      call("PUT", `/admin-api/tombolas/${id}`, AdminTombolaList, input),
    drawTombola: (id: string) => call("POST", `/admin-api/tombolas/${id}/draw`, AdminTombolaList, {}),
    forfeitTombolaWinner: (id: string, winnerId: string) =>
      call("POST", `/admin-api/tombolas/${id}/winners/${winnerId}/forfeit`, AdminTombolaList, {}),
    referrers: () => call("GET", "/admin-api/referrals", AdminReferrerList),
    setReferralActive: (customerId: string, active: boolean) =>
      call("PUT", `/admin-api/referrals/${customerId}`, AdminReferrerList, { active }),
    ratings: (low = false) => call("GET", `/admin-api/ratings${low ? "?low=1" : ""}`, RatingList),
    ratingHandled: (id: string, input: RatingHandledInput) =>
      call("POST", `/admin-api/ratings/${id}/handled`, RatingList, input),
    complaints: (status?: "open" | "all") =>
      call("GET", `/admin-api/complaints${status === "all" ? "?status=all" : ""}`, ComplaintList),
    addComplaint: (input: StaffComplaintInput) => call("POST", "/admin-api/complaints", ComplaintList, input),
    resolveComplaint: (id: string, resolution: ComplaintResolution) =>
      call("POST", `/admin-api/complaints/${id}/resolve`, ComplaintList, resolution),
    /** The whole register as CSV (for the accountant or an inspection). */
    complaintsCsvUrl: () => `${base}/admin-api/complaints.csv`,
    /** Invoice for a paid order after the sale, without the customer's deadline (D-067). */
    issueInvoice: (id: string, request: InvoiceRequest) =>
      call("POST", `/admin-api/orders/${id}/invoice`, AdminOrder, request),
    /** Direct links (the staff cookie goes along): document PDFs and the monthly reports. */
    documentUrl: (orderId: string, documentId: string) =>
      `${base}/admin-api/orders/${orderId}/documents/${documentId}`,
    marginReport: (year: number, month: number) =>
      call("GET", `/admin-api/reports/margin?year=${year}&month=${month}`, MarginReport),
    marginCsvUrl: (year: number, month: number) =>
      `${base}/admin-api/reports/margin.csv?year=${year}&month=${month}`,
    saveBatchCosts: (id: string, costs: BatchCosts) =>
      call("PUT", `/admin-api/batches/${id}/costs`, BatchDetail, costs),
    reportUrl: (report: "nap-audit" | "sales", year: number, month: number) =>
      `${base}/admin-api/reports/${report}?year=${year}&month=${month}`,
    ossReportUrl: (year: number, quarter: number) =>
      `${base}/admin-api/reports/oss?year=${year}&quarter=${quarter}`,
    /** CSV template for the product import (direct link; the staff cookie goes along). */
    importTemplateUrl: () => `${base}/admin-api/products/import-template`,
    importProducts: (csv: string, dryRun: boolean) =>
      call("POST", "/admin-api/products/import", ProductImportReport, { csv, dryRun }),
    salesReadiness: () => call("GET", "/admin-api/sales", SalesReadiness),
    setSales: (enabled: boolean) => call("PUT", "/admin-api/sales", SalesReadiness, { enabled }),
    home: () => call("GET", "/admin-api/home", AdminHome),
    saveHome: (input: HomeSettingsInput) => call("PUT", "/admin-api/home", AdminHome, input),
    setHomePhoto: (file: Blob) => call("POST", "/admin-api/home/referral-photo", AdminHome, file),
    removeHomePhoto: () => call("DELETE", "/admin-api/home/referral-photo", AdminHome),
    setShopHidden: (hidden: boolean) =>
      call("PUT", "/admin-api/sales/visibility", SalesReadiness, { hidden }),
    approveLegalPage: (page: string, approved: boolean) =>
      call("PUT", "/admin-api/sales/legal", SalesReadiness, { page, approved }),
    addNapUpdate: (input: { kind: string; changedOn: string; note: string | null }) =>
      call("POST", "/admin-api/sales/nap-updates", SalesReadiness, input),
    markNapUpdateSubmitted: (id: string) =>
      call("POST", `/admin-api/sales/nap-updates/${id}/submitted`, SalesReadiness, {}),
    listImages: (productId: string) => call("GET", `/admin-api/products/${productId}/images`, AdminImageList),
    /** Uploads one photo (JPEG, PNG, WebP or AVIF); the server makes the sizes and strips EXIF. */
    uploadImage: (productId: string, file: Blob) =>
      call("POST", `/admin-api/products/${productId}/images`, AdminImageList, file),
    saveImageAlt: (productId: string, imageId: string, alt: Localized) =>
      call("PUT", `/admin-api/products/${productId}/images/${imageId}`, AdminImageList, { alt }),
    orderImages: (productId: string, ids: string[]) =>
      call("PUT", `/admin-api/products/${productId}/images-order`, AdminImageList, { ids }),
    deleteImage: (productId: string, imageId: string) =>
      call("DELETE", `/admin-api/products/${productId}/images/${imageId}`, AdminImageList),
    // ---- M2: suppliers, batches, hub ----
    suppliers: () => call("GET", "/admin-api/suppliers", SupplierList),
    saveSupplier: (supplier: Supplier) =>
      call("PUT", `/admin-api/suppliers/${supplier.id}`, Supplier, supplier),
    supplierOffers: (id: string) => call("GET", `/admin-api/suppliers/${id}/offers`, SupplierOfferList),
    saveOffer: (id: string, offer: SupplierOfferInput) =>
      call("PUT", `/admin-api/suppliers/${id}/offers`, SupplierOfferList, offer),
    /** A price list (CSV text, comma or semicolon) for one supplier. */
    importOffers: (id: string, csv: string) =>
      call("POST", `/admin-api/suppliers/${id}/offers/import`, OfferImportResult, { csv }),
    operationsSettings: () => call("GET", "/admin-api/operations/settings", OperationsSettings),
    saveHubAddress: (hub: HubAddress) =>
      call("PUT", "/admin-api/operations/settings", OperationsSettings, hub),
    runOperations: () => call("POST", "/admin-api/operations/run", OperationsRun, {}),
    batches: () => call("GET", "/admin-api/batches", BatchList),
    batch: (id: string) => call("GET", `/admin-api/batches/${id}`, BatchDetail),
    closeBatch: (id: string) => call("POST", `/admin-api/batches/${id}/close`, BatchDetail, {}),
    /** The purchase order file of a closed batch (direct link; the staff cookie goes along). */
    purchaseOrderUrl: (id: string) => `${base}/admin-api/batches/${id}/purchase-order.csv`,
    batchOrdered: (id: string, supplierReference: string | null) =>
      call("POST", `/admin-api/batches/${id}/ordered`, BatchDetail, { supplierReference }),
    batchShipped: (id: string, tracking: string | null) =>
      call("POST", `/admin-api/batches/${id}/shipped`, BatchDetail, { tracking }),
    scanReceived: (id: string, code: string) =>
      call("POST", `/admin-api/hub/batches/${id}/scan`, ScanResult, { code }),
    setReceived: (id: string, supplierSku: string, receivedQty: number) =>
      call("PUT", `/admin-api/hub/batches/${id}/received`, BatchDetail, { supplierSku, receivedQty }),
    finishReceiving: (id: string) => call("POST", `/admin-api/hub/batches/${id}/done`, BatchDetail, {}),
    /** Damaged units of one supplier SKU while receiving (0 removes them). */
    setDamage: (id: string, damage: DamageInput) =>
      call("PUT", `/admin-api/hub/batches/${id}/damage`, BatchDetail, damage),
    uploadDamagePhoto: (id: string, supplierSku: string, file: Blob) =>
      call(
        "POST",
        `/admin-api/hub/batches/${id}/damage-photo?sku=${encodeURIComponent(supplierSku)}`,
        BatchDetail,
        file,
      ),
    damagePhotoUrl: (damageId: string) => `${base}/admin-api/hub/damage/${damageId}/photo`,
    returns: () => call("GET", "/admin-api/hub/returns", ReturnList),
    returnReceived: (id: string) => call("POST", `/admin-api/hub/returns/${id}/received`, ReturnList, {}),
    decideReturn: (id: string, input: ReturnDecisionInput) =>
      call("PUT", `/admin-api/hub/returns/${id}/decision`, ReturnList, input),
    /** Admin only: refunds the accepted lines (or closes the return as refused), D-070. */
    refundReturn: (id: string) => call("POST", `/admin-api/hub/returns/${id}/refund`, ReturnList, {}),
    shortages: () => call("GET", "/admin-api/hub/shortages", ShortageList),
    shortageClaimSent: (id: string) => call("POST", `/admin-api/hub/shortages/${id}/claim`, ShortageList, {}),
    shortageArrived: (id: string) => call("POST", `/admin-api/hub/shortages/${id}/arrived`, ShortageList, {}),
    /** Admin only: refunds the units to the card, with storno / credit note and e-mail (D-064). */
    refundShortage: (id: string) => call("POST", `/admin-api/hub/shortages/${id}/refund`, ShortageList, {}),
    packQueue: () => call("GET", "/admin-api/hub/packing", PackQueue),
    packOrder: (id: string, input: PackInput) =>
      call("POST", `/admin-api/hub/orders/${id}/pack`, PackQueue, input),
    packingSlip: (id: string) => call("GET", `/admin-api/hub/orders/${id}/packing-slip`, PackingSlip),
    cancelParcel: (id: string) => call("POST", `/admin-api/hub/parcels/${id}/cancel`, PackQueue, {}),
    /** Label PDF (direct link; the staff cookie goes along). */
    labelUrl: (parcelId: string) => `${base}/admin-api/hub/parcels/${parcelId}/label`,
    deliveries: (show: DeliveryFilter, q = "") =>
      call("GET", `/admin-api/deliveries?${new URLSearchParams({ show, q })}`, AdminDeliveryList),
    /** Asks the courier about this parcel now. */
    checkDelivery: (id: string) => call("POST", `/admin-api/deliveries/${id}/check`, AdminDelivery, {}),
    handOver: (trackingNumber: string) =>
      call("POST", "/admin-api/hub/handover", HandOverResult, { trackingNumber }),
    categories: () => call("GET", "/catalogue/categories", CategoryList),
    groups: () => call("GET", "/catalogue/groups", GroupList),
  };
}

export type AdminClient = ReturnType<typeof createAdminClient>;
