import type { Category, Group, ProductCard, ProductDetail, ProductListFilters } from "@kummie/contracts";

/** A product card with whether any of its versions can be bought right now (D-063). */
export type CatalogueCard = { card: ProductCard; available: boolean };
export type CardQuery = {
  slugs?: string[];
  sourcing?: ProductCard["sourcing"];
  available?: true;
  limited?: true;
  exchangeOnly?: boolean;
  limit: number;
};

/** Read side of the catalogue. Only published products are ever returned. */
export interface CatalogueRepository {
  listCategories(): Promise<Category[]>;
  /** Every group, or only those with a published product. */
  listGroups(options?: { withProducts?: boolean | undefined }): Promise<Group[]>;
  listProducts(filters: ProductListFilters): Promise<{ items: ProductCard[]; total: number }>;
  /** Cards for blocks such as the home page, newest first. */
  listCards(query: CardQuery): Promise<CatalogueCard[]>;
  getProduct(slug: string): Promise<ProductDetail | null>;
}

/** Public URL of a stored image path (disk storage on Bulinfo, served by Apache). */
export function mediaUrl(mediaBaseUrl: string, path: string): string {
  return `${mediaBaseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}
