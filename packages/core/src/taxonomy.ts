/**
 * Merch taxonomy, category → subcategory, from `data/seed/merch-taxonomy.json` (D-012).
 * Kept as typed constants; `taxonomy.test.ts` fails if this drifts from the seed file.
 * "Limited" is not a category — it is `product.isLimited`.
 */
export const TAXONOMY = [
  {
    id: "albums",
    bg: "Албуми",
    en: "Albums",
    ro: "Albume",
    subcategories: [
      { id: "album", bg: "Албум", en: "Album", ro: "Album" },
      { id: "photobook", bg: "Фотокнига", en: "Photobook", ro: "Photobook" },
    ],
  },
  {
    id: "photocards-paper",
    bg: "Фотокарти и хартия",
    en: "Photocards & paper",
    ro: "Photocarduri și hârtie",
    subcategories: [
      { id: "photocards", bg: "Фотокарти", en: "Photocards", ro: "Photocarduri" },
      { id: "posters", bg: "Постери", en: "Posters", ro: "Postere" },
      { id: "mini-posters", bg: "Мини постери", en: "Mini posters", ro: "Mini-postere" },
      { id: "postcards", bg: "Картички", en: "Postcards", ro: "Cărți poștale" },
      { id: "stickers", bg: "Стикери", en: "Stickers", ro: "Stickere" },
      { id: "lyrics-books", bg: "Книжки с текстове", en: "Lyrics books", ro: "Cărți cu versuri" },
      { id: "calendars", bg: "Календари", en: "Calendars", ro: "Calendare" },
      { id: "stationery", bg: "Канцелария", en: "Stationery", ro: "Papetărie" },
    ],
  },
  {
    id: "apparel",
    bg: "Облекло",
    en: "Apparel",
    ro: "Îmbrăcăminte",
    subcategories: [
      { id: "t-shirts", bg: "Тениски", en: "T-shirts", ro: "Tricouri" },
      { id: "hoodies", bg: "Суитшърти с качулка", en: "Hoodies", ro: "Hanorace cu glugă" },
      { id: "sweatshirts", bg: "Блузи", en: "Sweatshirts", ro: "Bluze" },
      { id: "jackets", bg: "Якета", en: "Jackets", ro: "Jachete" },
      { id: "caps", bg: "Шапки", en: "Caps", ro: "Șepci" },
      { id: "other-apparel", bg: "Друго облекло", en: "Other apparel", ro: "Alte articole de îmbrăcăminte" },
    ],
  },
  {
    id: "accessories",
    bg: "Аксесоари",
    en: "Accessories",
    ro: "Accesorii",
    subcategories: [
      { id: "keychains", bg: "Ключодържатели", en: "Keychains", ro: "Brelocuri" },
      { id: "bags", bg: "Чанти", en: "Bags", ro: "Genți" },
      { id: "pouches", bg: "Несесери", en: "Pouches", ro: "Portfarduri" },
      { id: "pins-badges", bg: "Значки", en: "Pins & badges", ro: "Insigne" },
      { id: "jewelry", bg: "Бижута", en: "Jewelry", ro: "Bijuterii" },
      { id: "phone-accessories", bg: "За телефона", en: "Phone accessories", ro: "Pentru telefon" },
      { id: "cups-tumblers", bg: "Чаши и термоси", en: "Cups & tumblers", ro: "Căni și termosuri" },
    ],
  },
  {
    id: "collectibles",
    bg: "Колекционерски",
    en: "Collectibles",
    ro: "De colecție",
    subcategories: [
      { id: "dolls", bg: "Кукли", en: "Dolls", ro: "Păpuși" },
      { id: "character-merch", bg: "Персонажи", en: "Character merchandise", ro: "Personaje" },
    ],
  },
  {
    id: "concert-tour",
    bg: "Концерти и турнета",
    en: "Concert & tour",
    ro: "Concerte și turnee",
    subcategories: [
      { id: "lightsticks", bg: "Лайтстикове", en: "Lightsticks", ro: "Lightstickuri" },
      { id: "concert-merch", bg: "Концертен мърч", en: "Concert merchandise", ro: "Merch de concert" },
      { id: "tour-merch", bg: "Мърч от турнета", en: "Tour merchandise", ro: "Merch de turneu" },
    ],
  },
  {
    id: "collector-supplies",
    bg: "За колекцията",
    en: "Collector supplies",
    ro: "Pentru colecție",
    subcategories: [
      { id: "binders", bg: "Класьори", en: "Binders", ro: "Bibliorafturi" },
      { id: "sleeves", bg: "Джобчета", en: "Sleeves", ro: "Folii de protecție" },
      { id: "toploaders", bg: "Топлоудъри", en: "Toploaders", ro: "Toploadere" },
      { id: "storage", bg: "Кутии", en: "Storage", ro: "Cutii" },
    ],
  },
] as const;

/** Product attributes that are deliberately not categories. */
export const PRODUCT_ATTRIBUTES = {
  keychainType: ["character", "member", "logo", "plush"],
  photocardType: ["album", "official", "pob", "lucky-draw", "event", "fansign-exclusive"],
  inclusions: ["random", "special-limited", "guaranteed"],
} as const;

type TaxonomyEntry = (typeof TAXONOMY)[number];

export type CategoryId = TaxonomyEntry["id"];
export type SubcategoryId = TaxonomyEntry["subcategories"][number]["id"];

export type Subcategory = { id: SubcategoryId; bg: string; en: string; ro: string };
export type Category = {
  id: CategoryId;
  bg: string;
  en: string;
  ro: string;
  subcategories: readonly Subcategory[];
};

export const CATEGORIES: readonly Category[] = TAXONOMY;

export function isCategoryId(value: string): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value);
}

export function isSubcategoryId(value: string): value is SubcategoryId {
  return CATEGORIES.some((category) => category.subcategories.some((sub) => sub.id === value));
}

export function categoryById(id: CategoryId): Category {
  const found = CATEGORIES.find((category) => category.id === id);
  if (!found) throw new Error(`Unknown category ${id}`);
  return found;
}

export function categoryOf(subcategory: SubcategoryId): Category {
  const found = CATEGORIES.find((category) => category.subcategories.some((sub) => sub.id === subcategory));
  if (!found) throw new Error(`Unknown subcategory ${subcategory}`);
  return found;
}

export function subcategoryById(id: SubcategoryId): Subcategory {
  return categoryOf(id).subcategories.find((sub) => sub.id === id) as Subcategory;
}
