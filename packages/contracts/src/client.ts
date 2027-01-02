import type { z } from "zod";
import { ArticleList, ArticleLookup } from "./article";
import { ConcertList, TourPage } from "./concerts";
import { ComebackList, GroupPage } from "./groups";
import { QuizList, QuizView } from "./interactive";
import {
  ApiError,
  CategoryList,
  GroupList,
  ProductDetail,
  ProductList,
  type ContentLocale,
  type ProductListQuery,
  type SiteLocale,
} from "./catalogue";
import { Health } from "./health";
import { HomePage } from "./home";
import { TraderInfo } from "./site";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError | null,
  ) {
    super(body?.message ?? `API request failed with HTTP ${status}`);
    this.name = "ApiRequestError";
  }
}

export type ApiClientOptions = {
  /** e.g. "http://localhost:3001" or "https://api.kummie.eu". */
  baseUrl: string;
  fetch?: FetchLike;
  headers?: Record<string, string>;
};

function toSearch(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

/** Typed client for the KUMMIE API. Every response is validated with the shared schema. */
export function createApiClient({ baseUrl, fetch: fetchImpl = fetch, headers = {} }: ApiClientOptions) {
  const base = baseUrl.replace(/\/$/, "");

  async function get<T extends z.ZodType>(path: string, schema: T): Promise<z.output<T>> {
    const response = await fetchImpl(`${base}${path}`, {
      headers: { accept: "application/json", ...headers },
    });
    const text = await response.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const parsed = ApiError.safeParse(json);
      throw new ApiRequestError(response.status, parsed.success ? parsed.data : null);
    }
    return schema.parse(json);
  }

  return {
    health: () => get("/health", Health),
    listCategories: () => get("/catalogue/categories", CategoryList),
    listGroups: (withProducts = false) =>
      get(`/catalogue/groups${withProducts ? "?withProducts=1" : ""}`, GroupList),
    listProducts: (query: ProductListQuery = {}) => get(`/catalogue/products${toSearch(query)}`, ProductList),
    getProduct: (slug: string) => get(`/catalogue/products/${encodeURIComponent(slug)}`, ProductDetail),
    /** Every block of the home page (D17). */
    home: (locale: SiteLocale) => get(`/home?locale=${locale}`, HomePage),
    traderInfo: () => get("/site/trader", TraderInfo),
    /** Published articles of a section, newest first (optionally only those with a product). */
    listArticles: (query: {
      section: "magazine" | "teen";
      locale: ContentLocale;
      limit?: number;
      sku?: string;
    }) =>
      get(
        `/articles?${new URLSearchParams(
          Object.entries(query).flatMap(([k, v]): [string, string][] =>
            v === undefined ? [] : [[k, String(v)]],
          ),
        ).toString()}`,
        ArticleList,
      ),
    getGroupPage: (id: string, locale: ContentLocale) =>
      get(`/groups/${encodeURIComponent(id)}?locale=${locale}`, GroupPage),
    /** Published comebacks: upcoming (from today) or the archive (`past`). */
    listComebacks: (locale: ContentLocale, past = false) =>
      get(`/comebacks?locale=${locale}${past ? "&past=1" : ""}`, ComebackList),
    /** Published concert dates in Europe: upcoming, or the last ones (`past`). */
    listConcerts: (past = false) => get(`/concerts${past ? "?past=1" : ""}`, ConcertList),
    getTour: (slug: string) => get(`/concerts/${encodeURIComponent(slug)}`, TourPage),
    listQuizzes: (locale: ContentLocale) => get(`/quizzes?locale=${locale}`, QuizList),
    getQuiz: (id: string, locale: ContentLocale) =>
      get(`/quizzes/${encodeURIComponent(id)}?locale=${locale}`, QuizView),
    getArticle: (section: "magazine" | "teen", slug: string, locale: ContentLocale) =>
      get(`/articles/${section}/${encodeURIComponent(slug)}?locale=${locale}`, ArticleLookup),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
