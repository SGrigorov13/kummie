import type { AdminHome, HeroCard, HomePage, HomeSettingsInput } from "@kummie/contracts";
import {
  businessDay,
  heroEvent,
  heroProduct,
  heroSides,
  HOME_ARTICLES,
  HOME_COMEBACKS,
  HOME_CONCERTS,
  HOME_GROUPS,
  HOME_PRODUCTS,
  homeProducts,
  contentLocale,
  type Locale,
} from "@kummie/core";
import { asc, desc, eq, sql } from "drizzle-orm";
import { readSetting, writeSetting } from "../admin/golive";
import type { StorageAdapter } from "../adapters/storage";
import { listArticles } from "../articles/service";
import type { CatalogueCard, CatalogueRepository } from "../catalogue/repository";
import type { Database } from "../db/client";
import { groups } from "../db/schema";
import { listConcerts } from "../concerts/service";
import { listComebacks } from "../groups/service";
import { listPolls } from "../interactive/service";
import { deletePhoto, storePhoto, type StoredPhoto } from "../media/store";
import { productImageView } from "../media/urls";
import { isShopHidden } from "../shop/visibility";

const KEY = "home";

type StoredHome = HomeSettingsInput & { referralImage: StoredPhoto | null };
const EMPTY: StoredHome = {
  pickSlug: null,
  eventId: null,
  productSlugs: [],
  referralText: null,
  referralAlt: { bg: "", en: "" },
  referralImage: null,
};

/** Stored choices over the defaults, so new fields need no data migration. */
async function readHome(db: Database): Promise<StoredHome> {
  return { ...EMPTY, ...(await readSetting<Partial<StoredHome>>(db, KEY, {})) };
}

export type HomeDeps = { db: Database; catalogue: CatalogueRepository; mediaBaseUrl: string };

/**
 * Checked groups only (D-012): first those with products in the shop, then the most followed. With a
 * hidden shop only followers count.
 */
async function homeGroups(db: Database, shopHidden: boolean) {
  const withProducts = sql<number>`(select count(*) from "products" p where p."group_id" = "groups"."id" and p."status" = 'published')`;
  const followers = sql<number>`(select count(*) from "customer_lists" l where l."kind" = 'follow' and l."item_id" = "groups"."id")`;
  return db
    .select({ id: groups.id, name: groups.name, generation: groups.generation })
    .from(groups)
    .where(eq(groups.editorialCheck, false))
    .orderBy(...(shopHidden ? [] : [desc(withProducts)]), desc(followers), asc(groups.name))
    .limit(HOME_GROUPS);
}

/** Every block of the home page (document 2, step 2.4). Nothing here is invented: no data, no block. */
export async function homePage(
  { db, catalogue, mediaBaseUrl }: HomeDeps,
  locale: Locale,
  now = new Date(),
): Promise<HomePage> {
  // Comebacks, articles and polls exist in Bulgarian and English only (D-115).
  const content = contentLocale(locale);
  const [settings, shopHidden] = await Promise.all([readHome(db), isShopHidden(db)]);
  const none: CatalogueCard[] = [];
  const cards = (query: Parameters<CatalogueRepository["listCards"]>[0]) =>
    shopHidden ? Promise.resolve(none) : catalogue.listCards(query);
  // One small pool on shared hosting (DB_POOL_MAX): a few queries at a time, not all at once.
  const [pinned, chosen, originals, inStock, newest] = await Promise.all([
    settings.pickSlug ? cards({ slugs: [settings.pickSlug], limit: 1 }) : none,
    settings.productSlugs.length ? cards({ slugs: settings.productSlugs, limit: HOME_PRODUCTS }) : none,
    // Exclusive Exchange items are priced in Kummies for members, so they are never picked by the rule.
    cards({ sourcing: "KUMMIE_ORIGINAL", available: true, exchangeOnly: false, limit: 1 }),
    cards({ available: true, exchangeOnly: false, limit: 1 }),
    cards({ limit: HOME_PRODUCTS * 2 }),
  ]);
  const [limited, comebacks, concerts, articles, polls, groupRows] = await Promise.all([
    cards({ limited: true, limit: 1 }),
    listComebacks(db, { locale: content, past: false }, now),
    listConcerts(db, { past: false, limit: 60 }, now),
    listArticles(db, mediaBaseUrl, { section: "magazine", locale: content, limit: HOME_ARTICLES }, now),
    listPolls(db, content, null, now),
    homeGroups(db, shopHidden),
  ]);

  // A postponed or cancelled concert is not something to look forward to.
  const ahead = concerts.filter((c) => c.status !== "postponed" && c.status !== "cancelled");
  const events = [
    ...comebacks.items.map((c) => ({
      id: c.id,
      kind: c.kind,
      date: c.date,
      card: { kind: "event" as const, event: c },
    })),
    ...ahead.map((c) => ({
      id: c.id,
      kind: "concert",
      date: c.date,
      card: { kind: "concert" as const, concert: c },
    })),
  ].toSorted((a, b) => a.date.localeCompare(b.date));
  const { left, right } = heroSides({
    shopHidden,
    product: heroProduct({
      pinned: pinned[0] ?? null,
      newestOriginal: originals[0] ?? null,
      newest: inStock[0] ?? null,
    }),
    event: heroEvent(settings.eventId, events, businessDay(now)),
    articles: articles.items,
  });
  const side = (card: NonNullable<typeof left>): HeroCard =>
    card.kind === "product"
      ? { kind: "product", product: card.product.card, available: card.product.available }
      : card.kind === "event"
        ? card.event.card
        : card;
  const image = settings.referralImage;
  const referral: HeroCard = {
    kind: "referral",
    // No Romanian text: the card keeps the standard Romanian copy from packages/i18n.
    text: settings.referralText?.[locale] || null,
    image: image
      ? productImageView(mediaBaseUrl, {
          ...image,
          altBg: settings.referralAlt.bg,
          altEn: settings.referralAlt.en,
          altRo: settings.referralAlt.ro ?? "",
        })
      : null,
  };
  // The admin's own order for the chosen products.
  const ordered = settings.productSlugs.flatMap((slug) => chosen.filter((c) => c.card.slug === slug));

  return {
    heroCards: [...(left ? [side(left)] : []), referral, ...(right ? [side(right)] : [])],
    shopHidden,
    hasLimited: limited.length > 0,
    products: homeProducts(
      ordered.map((c) => c.card),
      newest.map((c) => c.card),
    ),
    comebacks: comebacks.items.slice(0, HOME_COMEBACKS),
    concerts: ahead.slice(0, HOME_CONCERTS),
    articles: articles.items,
    poll: polls.items.find((p) => p.open) ?? null,
    groups: groupRows,
  };
}

// ---------- Admin ----------

export async function homeForStaff(db: Database, mediaBaseUrl: string): Promise<AdminHome> {
  const { referralImage: image, ...rest } = await readHome(db);
  const view = image ? productImageView(mediaBaseUrl, { ...image, altBg: "", altEn: "" }) : null;
  return { ...rest, referralImage: view && { url: view.url, width: view.width, height: view.height } };
}

export async function saveHome(db: Database, input: HomeSettingsInput, staffId: string | null) {
  const { referralImage } = await readHome(db);
  await writeSetting(db, KEY, { ...input, referralImage }, staffId);
}

/** Replaces (or, with null, removes) the photo of the "Доведи приятел" card. */
export async function setReferralPhoto(
  db: Database,
  storage: StorageAdapter,
  bytes: Uint8Array | null,
  staffId: string | null,
) {
  const referralImage = bytes ? await storePhoto(storage, "home", bytes) : null;
  const before = await readHome(db);
  await writeSetting(db, KEY, { ...before, referralImage }, staffId);
  if (before.referralImage) await deletePhoto(storage, before.referralImage);
}
