/**
 * Drizzle schema. Change it here, then `pnpm --filter api db:generate` writes the SQL migration into
 * ./drizzle. Never edit an applied migration; add a new one.
 *
 * Money is integer euro cents incl. VAT (D-025). Bilingual text is stored as `*_bg` / `*_en` columns
 * for single strings and as `{ bg, en }` JSON for lists.
 */
import type { Review } from "@kummie/contracts";
import {
  CONCERT_SOURCES,
  CONCERT_STATUSES,
  type AnnouncedDate,
  type ConcertCountry,
  type ConcertSale,
} from "@kummie/core";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  bigint,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Romanian is optional and falls back to English (D-115). */
type Localized = { bg: string; en: string; ro?: string | undefined };

export const sourcingEnum = pgEnum("sourcing", [
  "OFFICIAL",
  "KUMMIE_ORIGINAL",
  "LICENSED",
  "SUPPLIER_DIRECT",
]);
/** LIMITED is deliberately absent: it comes only from `products.is_limited` (badges.json rules). */
export const productStateEnum = pgEnum("product_state", ["NEW_DROP", "IN_STOCK_EU", "PRE_ORDER"]);
export const productStatusEnum = pgEnum("product_status", ["draft", "published", "archived"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------- Catalogue reference data (seeded) ----------

/** Artist/group metadata only — no logos, photos or artwork (D-012). */
export const groups = pgTable(
  "groups",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    generation: integer("generation").notNull(),
    aka: text("aka"),
    /** True until an editor confirms the entry; the group page is public only after that (D-012). */
    editorialCheck: boolean("editorial_check").notNull().default(true),
    /** Facts for the group page (M4 part 2): text and official links only — no photos or logos. */
    agency: text("agency").notNull().default(""),
    debutDate: date("debut_date", { mode: "string" }),
    fandom: text("fandom").notNull().default(""),
    colors: text("colors").notNull().default(""),
    lightstick: text("lightstick").notNull().default(""),
    /** Stage names only (D-087: no member pages). */
    members: jsonb("members").$type<string[]>().notNull().default([]),
    description: jsonb("description").$type<Localized>().notNull().default({ bg: "", en: "" }),
    links: jsonb("links").$type<{ label: string; url: string }[]>().notNull().default([]),
    /** Sent back by a reviewer with a note (D-127); null when there is nothing to change. */
    review: jsonb("review").$type<Review>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [check("groups_generation_range", sql`${t.generation} between 1 and 5`)],
);

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  nameBg: text("name_bg").notNull(),
  nameEn: text("name_en").notNull(),
  nameRo: text("name_ro").notNull().default(""),
  position: integer("position").notNull(),
});

export const subcategories = pgTable(
  "subcategories",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    nameBg: text("name_bg").notNull(),
    nameEn: text("name_en").notNull(),
    nameRo: text("name_ro").notNull().default(""),
    position: integer("position").notNull(),
  },
  (t) => [index("subcategories_category_idx").on(t.categoryId)],
);

// ---------- Products ----------

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** URL slug, e.g. "kum-binder". */
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summaryBg: text("summary_bg").notNull().default(""),
    summaryEn: text("summary_en").notNull().default(""),
    /** Empty = the Romanian page shows the English text with a label (D-115). */
    summaryRo: text("summary_ro").notNull().default(""),
    subcategoryId: text("subcategory_id")
      .notNull()
      .references(() => subcategories.id),
    groupId: text("group_id").references(() => groups.id),
    sourcing: sourcingEnum("sourcing").notNull(),
    state: productStateEnum("state"),
    /** The ONLY thing that turns the UI pink. */
    isLimited: boolean("is_limited").notNull().default(false),
    /** Pre-orders: the day the product comes out (shown in the "Предзаказ" block). */
    releaseDate: date("release_date", { mode: "string" }),
    /** Exclusive Exchange: bought only with Kummies, by members, never with money (D-080). */
    exchangeOnly: boolean("exchange_only").notNull().default(false),
    status: productStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** Sample data for testing; never real stock or authorisation. */
    isDemo: boolean("is_demo").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("products_slug_unique").on(t.slug),
    index("products_status_idx").on(t.status),
    index("products_subcategory_idx").on(t.subcategoryId),
    index("products_group_idx").on(t.groupId),
  ],
);

/** A sellable version of a product (album version, size…). */
export const variants = pgTable(
  "variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    sku: text("sku").notNull(),
    /** Consumer price incl. VAT, the same in every country (D-025). */
    priceCents: integer("price_cents").notNull(),
    position: integer("position").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("variants_sku_unique").on(t.sku),
    index("variants_product_idx").on(t.productId),
    check("variants_price_positive", sql`${t.priceCents} > 0`),
  ],
);

/** Everything the product page must show under GPSR Art. 19. One row per product. */
export const productCompliance = pgTable("product_compliance", {
  productId: uuid("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  dispatchEstimateBg: text("dispatch_estimate_bg"),
  dispatchEstimateEn: text("dispatch_estimate_en"),
  dispatchEstimateRo: text("dispatch_estimate_ro"),
  /** ISO country codes the product can be delivered to. */
  deliveryRegions: text("delivery_regions")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  manufacturer: text("manufacturer"),
  euResponsiblePerson: text("eu_responsible_person"),
  safetyInfo: jsonb("safety_info").$type<Localized | null>(),
  warnings: jsonb("warnings").$type<Localized[]>().notNull().default([]),
  /** Explicit "no specific safety information or warnings". */
  safetyNone: boolean("safety_none").notNull().default(false),
  returnExceptions: jsonb("return_exceptions").$type<Localized[]>().notNull().default([]),
  /** Explicit "no exceptions beyond the legal ones". */
  returnExceptionsNone: boolean("return_exceptions_none").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Product photos (never artist photos, logos or album art in our own assets). */
export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    altBg: text("alt_bg").notNull().default(""),
    altEn: text("alt_en").notNull().default(""),
    altRo: text("alt_ro").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("product_images_product_idx").on(t.productId)],
);

/** Free-form search keywords per product (later: full-text search). */
export const productKeywords = pgTable(
  "product_keywords",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.keyword] })],
);

// ---------- Staff, sessions, audit and settings ----------

export const staffRoleEnum = pgEnum("staff_role", ["admin", "hub", "content"]);

/** Internal users of the admin panel. 2FA (TOTP) is mandatory (ARCHITECTURE §8). */
export const staffUsers = pgTable(
  "staff_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: staffRoleEnum("role").notNull(),
    /** argon2id hash. */
    passwordHash: text("password_hash").notNull(),
    /** TOTP secret, encrypted with STAFF_SECRET_KEY (AES-256-GCM). Null until enrolled. */
    totpSecretEnc: text("totp_secret_enc"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    /** Last accepted TOTP time step, so a code can never be used twice. */
    totpLastStep: integer("totp_last_step"),
    active: boolean("active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("staff_users_email_unique").on(sql`lower(${t.email})`)],
);

/** Server-side staff sessions; only the SHA-256 of the cookie token is stored. */
export const staffSessions = pgTable(
  "staff_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    userAgent: text("user_agent"),
  },
  (t) => [index("staff_sessions_staff_idx").on(t.staffId)],
);

/** Append-only record of staff changes to products, orders, refunds, Kummies and settings. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id").references(() => staffUsers.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entity, t.entityId), index("audit_log_at_idx").on(t.at)],
);

/** Key/value business settings edited in admin (company data, НАП numbers, OSS date, fees…). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => staffUsers.id),
});

// ---------- Customers (M1 Task 4) ----------

export const accountLocaleEnum = pgEnum("account_locale", ["bg", "en", "ro"]);
export const shippingCountryEnum = pgEnum("shipping_country", ["BG", "RO", "GR"]);
export const customerTokenPurposeEnum = pgEnum("customer_token_purpose", ["verify_email", "reset_password"]);
export const consentKindEnum = pgEnum("consent_kind", [
  "terms",
  "notify_comebacks",
  "notify_restocks",
  "notify_order_status",
  "notify_club_drops",
  "personalised_ads",
]);

/**
 * One customer record for web and app. `deleted_at` closes the account at once (GDPR request);
 * `erased_at` is set when the background job has removed the personal data.
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    /** argon2id hash; empty after erasure. */
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    locale: accountLocaleEnum("locale").notNull().default("bg"),
    /** Age gate (A2). Under 18 is derived from it every time, so it changes on the birthday. */
    birthDate: date("birth_date", { mode: "string" }),
    /** Invoice data the customer asked us to keep, per kind (MSG-010). */
    savedInvoices: jsonb("saved_invoices").$type<SavedInvoicesJson>().notNull().default({}),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("customers_email_unique").on(sql`lower(${t.email})`)],
);

type InvoicePersonJson = { kind: "person"; name: string; address: string };
/** Invoices before MSG-010 have no country: they are Bulgarian. */
type InvoiceBgJson = {
  kind: "company";
  country?: "BG";
  name: string;
  eik: string;
  vatNumber: string | null;
  address: string;
};
type InvoiceRoJson = {
  kind: "company";
  country: "RO";
  name: string;
  cui: string;
  regCom: string | null;
  vatNumber: string | null;
  address: string;
};
export type InvoiceJson = InvoicePersonJson | InvoiceBgJson | InvoiceRoJson;
type SavedInvoicesJson = { person?: InvoiceJson; BG?: InvoiceJson; RO?: InvoiceJson };

/** Server-side customer sessions; only the SHA-256 of the cookie token is stored. */
export const customerSessions = pgTable(
  "customer_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    userAgent: text("user_agent"),
  },
  (t) => [index("customer_sessions_customer_idx").on(t.customerId)],
);

/** Single-use links sent by e-mail (verify e-mail, reset password); only the SHA-256 is stored. */
export const customerTokens = pgTable(
  "customer_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    purpose: customerTokenPurposeEnum("purpose").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("customer_tokens_customer_idx").on(t.customerId, t.purpose)],
);

export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    postcode: text("postcode").notNull(),
    country: shippingCountryEnum("country").notNull(),
    phone: text("phone").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("addresses_customer_idx").on(t.customerId)],
);

/**
 * Append-only consent history (proof of consent, GDPR Art. 7): the latest row per kind is the
 * current choice. Kept after erasure — it holds no personal data besides the customer id.
 */
export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    kind: consentKindEnum("kind").notNull(),
    granted: boolean("granted").notNull(),
    /** Where it was given: "signup", "account", "system" (e.g. switched off for a minor). */
    source: text("source").notNull(),
    /** Version of the text agreed to (terms); null for simple switches. */
    version: text("version"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consents_customer_kind_idx").on(t.customerId, t.kind, t.at)],
);

// ---------- Background jobs (outbox) ----------

export const jobStatusEnum = pgEnum("job_status", ["pending", "running", "done", "failed"]);

/**
 * Outbox for work done outside the request: e-mails now, notifications and erasure later.
 * Picked up right after the request and by the `tick` cron as the safety net (retries with backoff).
 */
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    /** The same key is never queued twice (e.g. one confirmation e-mail per order). */
    idempotencyKey: text("idempotency_key").notNull(),
    status: jobStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("jobs_idempotency_unique").on(t.idempotencyKey),
    index("jobs_due_idx").on(t.status, t.runAt),
  ],
);

// ---------- Cart, orders, payments, Kummies (M1 Tasks 6–7) ----------

/** One open cart per customer, or per guest browser (cookie token, only its SHA-256 stored). */
export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    guestTokenHash: text("guest_token_hash"),
    country: shippingCountryEnum("country").notNull().default("BG"),
    /** A Club Drop opened from its link for this cart (checked against its dates). */
    clubDropId: uuid("club_drop_id"),
    /** A promo code entered in the cart (members only, D-085). */
    promoCodeId: uuid("promo_code_id"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("carts_customer_unique").on(t.customerId),
    uniqueIndex("carts_guest_unique").on(t.guestTokenHash),
  ],
);

export const cartLines = pgTable(
  "cart_lines",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => variants.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check("cart_lines_qty", sql`${t.qty} between 1 and 20`),
  ],
);

export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "paid",
  "batched",
  "ordered_from_supplier",
  "supplier_shipped",
  "received_at_hub",
  "packed",
  "handed_to_carrier",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded",
  "exception",
]);

type DeliveryAddressJson = {
  name: string;
  line1: string;
  line2: string | null;
  city: string;
  postcode: string;
  country: "BG" | "RO" | "GR";
  phone: string;
};

/**
 * An order. Prices, the VAT rate and VAT amount are copied in when it is created and never
 * recalculated (frozen); `paid_at` is set only from the payment provider's webhook.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Running number for people: KUM-1001, KUM-1002 …, or from the owner's range (D-134). */
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity({ startWith: 1001 }),
    customerId: uuid("customer_id").references(() => customers.id),
    /**
     * Guests open their order with this key (in the e-mail link). Stored as is: it only shows this one
     * order, exactly like the e-mail that carries it, and the confirmation e-mail must include it.
     */
    accessKey: text("access_key"),
    cartId: uuid("cart_id"),
    email: text("email").notNull(),
    locale: accountLocaleEnum("locale").notNull(),
    status: orderStatusEnum("status").notNull().default("pending_payment"),
    country: shippingCountryEnum("country").notNull(),
    address: jsonb("address").$type<DeliveryAddressJson>().notNull(),
    invoice: jsonb("invoice").$type<InvoiceJson | null>(),
    goodsCents: integer("goods_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    /** Country whose VAT applies (BG before the OSS date, A12) and its rate in basis points. */
    vatCountry: text("vat_country").notNull(),
    vatRateBp: integer("vat_rate_bp").notNull(),
    vatCents: integer("vat_cents").notNull(),
    shippingVatCents: integer("shipping_vat_cents").notNull(),
    kummies: integer("kummies").notNull(),
    /** Kummies the customer used on this order and the discount they gave (D-030, D-075). */
    kummiesSpent: integer("kummies_spent").notNull().default(0),
    /** Bought during this Club Drop (no €30 minimum, free delivery, limited items, D-080). */
    clubDropId: uuid("club_drop_id"),
    /** The promo code spent on this order (D-085) and what it changed. */
    promoCodeId: uuid("promo_code_id"),
    /** ×2 with "Двойни Kummies": the order earns (and a refund re-counts) twice the Kummies. */
    earnMultiplier: integer("earn_multiplier").notNull().default(1),
    /** Value of 100 Kummies on this order: 500 (€5), or 1000 with "Двойна стойност". */
    kummiesBlockCents: integer("kummies_block_cents").notNull().default(500),
    kummiesDiscountCents: integer("kummies_discount_cents").notNull().default(0),
    termsVersion: text("terms_version").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("orders_seq_unique").on(t.seq),
    index("orders_customer_idx").on(t.customerId, t.createdAt),
    index("orders_status_idx").on(t.status),
    check(
      "orders_total",
      sql`${t.totalCents} = ${t.goodsCents} + ${t.shippingCents} - ${t.kummiesDiscountCents} and ${t.totalCents} >= 0`,
    ),
  ],
);

export const orderLines = pgTable(
  "order_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => variants.id),
    productId: uuid("product_id").references(() => products.id),
    title: text("title").notNull(),
    version: text("version").notNull(),
    sku: text("sku").notNull(),
    sourcing: sourcingEnum("sourcing").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    qty: integer("qty").notNull(),
    lineTotalCents: integer("line_total_cents").notNull(),
    /** This line's share of the order VAT (the shares add up exactly, D-016). */
    vatCents: integer("vat_cents").notNull(),
    dispatchEstimate: jsonb("dispatch_estimate").$type<Localized>().notNull(),
    position: integer("position").notNull(),
    /** This line's share of the order's Kummies discount (exact cents, D-075). */
    discountCents: integer("discount_cents").notNull().default(0),
    /** Exclusive Exchange: the Kummies this line cost (its value is in `discountCents`, D-080). */
    kummiesCost: integer("kummies_cost").notNull().default(0),
    /** Units refunded instead of shipped (missing or damaged, D-064); they are not packed. */
    refundedQty: integer("refunded_qty").notNull().default(0),
  },
  (t) => [index("order_lines_order_idx").on(t.orderId)],
);

/** Append-only order history: every status change and payment outcome. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    fromStatus: orderStatusEnum("from_status"),
    toStatus: orderStatusEnum("to_status"),
    /** "customer", "provider", "system" or "staff:<id>". */
    actor: text("actor").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.at)],
);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "authorized",
  "captured",
  "failed",
  "cancelled",
  "refunded",
  "partially_refunded",
]);

/** One row per payment attempt (provider session). */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    sessionId: text("session_id").notNull(),
    providerPaymentId: text("provider_payment_id"),
    /** From the bank on authorisation; printed on the Н-18 receipt and in the monthly XML. */
    authCode: text("auth_code"),
    terminalId: text("terminal_id"),
    transactionRef: text("transaction_ref"),
    amountCents: integer("amount_cents").notNull(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    failureReason: text("failure_reason"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("payments_session_unique").on(t.provider, t.sessionId),
    index("payments_order_idx").on(t.orderId),
  ],
);

export const kummiesEntryEnum = pgEnum("kummies_entry", [
  "earn",
  "spend",
  "expire",
  "revoke",
  "adjust",
  "restore",
  "referral",
]);

/**
 * Append-only Kummies ledger (D-027, D-031, D-032). Earn rows carry the validity window; the
 * balance and lots are worked out by `@kummie/core`. One earn per order.
 */
export const kummiesLedger = pgTable(
  "kummies_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id),
    kind: kummiesEntryEnum("kind").notNull(),
    /** Positive for earn/adjust up, negative for spend/expire/revoke. */
    amount: integer("amount").notNull(),
    earnedOn: date("earned_on", { mode: "string" }),
    validUntil: date("valid_until", { mode: "string" }),
    /** Tells apart several rows of one kind for one order (e.g. a restore per refund); "" otherwise. */
    ref: text("ref").notNull().default(""),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("kummies_ledger_customer_idx").on(t.customerId),
    uniqueIndex("kummies_ledger_order_kind_ref_unique").on(t.orderId, t.kind, t.ref),
  ],
);

export const refundReasonEnum = pgEnum("refund_reason", [
  "shortage",
  "withdrawal",
  "cancelled",
  "damaged",
  "other",
]);
export const refundStatusEnum = pgEnum("refund_status", ["succeeded", "pending", "failed"]);

/**
 * Money returned to the customer through the provider. A full refund on cancellation now; partial
 * refunds per line (shortages, withdrawals) in M2. Sales documents (credit notes) point here (Task 9).
 */
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    providerRefundId: text("provider_refund_id"),
    amountCents: integer("amount_cents").notNull(),
    reason: refundReasonEnum("reason").notNull(),
    status: refundStatusEnum("status").notNull(),
    /** "customer", "system" or "staff:<id>". */
    actor: text("actor").notNull(),
    /** Same key → the provider refunds once, even when we retry. */
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    uniqueIndex("refunds_idempotency_unique").on(t.idempotencyKey),
    check("refunds_amount", sql`${t.amountCents} > 0`),
  ],
);

// ---------- Sales documents (Н-18 чл. 52о, ЗДДС) — M1 Task 9 ----------

export const documentKindEnum = pgEnum("document_kind", [
  "receipt",
  "receipt_storno",
  "invoice",
  "credit_note",
]);

/**
 * Numbering per series (D-131, D-134): gapless for the tax documents, and the owner's ranges for
 * orders, deliveries and return orders. The row is locked by the UPDATE inside the
 * transaction that issues the document, so two payments never get the same number, and a rolled
 * back transaction gives its number back.
 */
export const documentSequences = pgTable("document_sequences", {
  series: text("series").primaryKey(),
  lastNumber: bigint("last_number", { mode: "number" }).notNull().default(0),
  /**
   * Range set by the accountant before the first document (D-067), so the platform never shares a
   * number with the accounting program. Null: from 1 to 9 999 999 999. Locked once a document exists.
   */
  firstNumber: bigint("first_number", { mode: "number" }),
  endNumber: bigint("end_number", { mode: "number" }),
});

export type DocumentSnapshot = {
  seller: {
    legalName: string | null;
    eik: string | null;
    vatNumber: string | null;
    address: string | null;
    email: string | null;
    eShopNumber: string | null;
  };
  buyer: {
    kind: "person" | "company";
    name: string;
    address: string;
    eik?: string;
    /** Romanian companies (MSG-010). */
    cui?: string;
    regCom?: string | null;
    vatNumber?: string | null;
  } | null;
  lines: { name: string; qty: number; unitPriceCents: number; totalCents: number; vatCents: number }[];
  payment: {
    method: string;
    terminalId: string | null;
    authCode: string | null;
    transactionRef: string | null;
  };
  qr: string | null;
  orderNumber: string;
  orderDate: string;
  vatCountry: string;
  /** Number of the document this one corrects (storno / credit note). */
  refersToNumber: string | null;
  /** Sale day when an invoice is issued later than the sale (D-067); otherwise the issue day. */
  taxEventDate?: string | null;
  /** Why the money went back (credit notes and storno for missing or damaged units, D-064). */
  reason?: string | null;
};

/**
 * Issued sales documents. Amounts are frozen copies (negative for storno and credit notes); the
 * snapshot holds the seller, buyer, lines and payment as printed, so a PDF can be reproduced
 * exactly at any time even if company data or products change later.
 */
export const salesDocuments = pgTable(
  "sales_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    kind: documentKindEnum("kind").notNull(),
    series: text("series").notNull(),
    number: bigint("number", { mode: "number" }).notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    /** Storno → original receipt; credit note → original invoice. */
    refersToId: uuid("refers_to_id"),
    refundId: uuid("refund_id").references(() => refunds.id),
    totalCents: integer("total_cents").notNull(),
    vatCents: integer("vat_cents").notNull(),
    vatRateBp: integer("vat_rate_bp").notNull(),
    snapshot: jsonb("snapshot").$type<DocumentSnapshot>().notNull(),
  },
  (t) => [
    uniqueIndex("sales_documents_number_unique").on(t.series, t.number),
    uniqueIndex("sales_documents_order_kind_unique")
      .on(t.orderId, t.kind)
      .where(sql`${t.kind} in ('receipt', 'invoice')`),
    index("sales_documents_order_idx").on(t.orderId),
    index("sales_documents_issued_idx").on(t.issuedAt),
  ],
);

// ---------------------------------------------------------------------------------------------
// M2 operations: supplier batches, the Bulgaria hub and parcels (docs/specs/M2-operations.md)
// ---------------------------------------------------------------------------------------------

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

/** Who we buy from. Purchase orders go out on the supplier's schedule (B1, B2). */
export const suppliers = pgTable("suppliers", {
  /** Short code, e.g. "kmoon". */
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Where purchase orders are e-mailed (the test supplier writes files instead). */
  orderEmail: text("order_email"),
  /** ISO weekdays (1 = Monday) on which the batch closes, Sofia time (D-063: Mon and Thu 08:30). */
  closeWeekdays: integer("close_weekdays")
    .array()
    .notNull()
    .default(sql`'{1,4}'`),
  closeHour: integer("close_hour").notNull().default(8),
  closeMinute: integer("close_minute").notNull().default(30),
  /** Minimum purchase order value in cents (0 = none, B2). */
  minOrderCents: integer("min_order_cents").notNull().default(0),
  /** Delivered Duty Paid (non-EU suppliers that offer it). */
  ddp: boolean("ddp").notNull().default(false),
  /** Ships from inside the EU (no customs). EU suppliers win over non-EU ones (D-063, B3). */
  inEu: boolean("in_eu").notNull().default(true),
  /**
   * Purchase orders go out by themselves (adapter). Off (D-063, Q39): the closed batch waits until
   * staff download the file, send it and mark the batch as ordered.
   */
  autoSend: boolean("auto_send").notNull().default(false),
  /** Working days from the batch closing until the goods reach the hub (delivery estimate, D-071). */
  transitDaysMin: integer("transit_days_min").notNull().default(2),
  transitDaysMax: integer("transit_days_max").notNull().default(5),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

/** A supplier's offer for one of our variants: their SKU and our cost (B3). */
export const supplierOffers = pgTable(
  "supplier_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => variants.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    supplierSku: text("supplier_sku").notNull(),
    unitCostCents: integer("unit_cost_cents").notNull(),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("supplier_offers_variant_supplier_unique").on(t.variantId, t.supplierId),
    index("supplier_offers_variant_idx").on(t.variantId),
    check("supplier_offers_cost_positive", sql`${t.unitCostCents} > 0`),
  ],
);

export const batchStatusEnum = pgEnum("batch_status", ["open", "closed", "ordered", "shipped", "received"]);

/** One consolidated purchase order to a supplier. At most one open batch per supplier. */
export const batches = pgTable(
  "batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity({ startWith: 1 }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    status: batchStatusEnum("status").notNull().default("open"),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    /** How often the closing was postponed for the minimum order value (B2). */
    postponed: integer("postponed").notNull().default(0),
    /** The batch's first closing time: the minimum order wait counts from here (D-063, B2). */
    firstClosesAt: timestamp("first_closes_at", { withTimezone: true }),
    /** "PO-2026-0001", set when the batch closes. */
    poReference: text("po_reference"),
    supplierReference: text("supplier_reference"),
    supplierTracking: text("supplier_tracking"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    orderedAt: timestamp("ordered_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    /** Other costs of the whole shipment: handling, bank fees… (landed cost, cents, D-074). */
    extraCostCents: integer("extra_cost_cents").notNull().default(0),
    /** Transport from the supplier to the hub, from the carrier's invoice (cents, D-074). */
    transportCents: integer("transport_cents").notNull().default(0),
    /** Customs duties and import VAT not reclaimed (non-EU suppliers; 0 inside the EU). */
    dutyCents: integer("duty_cents").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("batches_one_open_per_supplier")
      .on(t.supplierId)
      .where(sql`${t.status} = 'open'`),
    uniqueIndex("batches_po_reference_unique").on(t.poReference),
    index("batches_status_idx").on(t.status),
  ],
);

/** One customer order line inside a batch. */
export const batchLines = pgTable(
  "batch_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => orderLines.id),
    supplierSku: text("supplier_sku").notNull(),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unitCostCents: integer("unit_cost_cents").notNull(),
    /** Units counted at the hub. */
    receivedQty: integer("received_qty").notNull().default(0),
  },
  (t) => [
    uniqueIndex("batch_lines_order_line_unique").on(t.orderLineId),
    index("batch_lines_batch_idx").on(t.batchId),
    index("batch_lines_order_idx").on(t.orderId),
  ],
);

/**
 * Units of one supplier SKU that arrived damaged (D-063 B5), entered while receiving. The good
 * units are counted as received; these become "damaged" shortages when receiving is done. The
 * photo is for the claim to the supplier (re-encoded, no metadata, staff only).
 */
export const batchDamage = pgTable(
  "batch_damage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    supplierSku: text("supplier_sku").notNull(),
    qty: integer("qty").notNull(),
    note: text("note"),
    photo: bytea("photo"),
    createdBy: uuid("created_by"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("batch_damage_batch_sku_unique").on(t.batchId, t.supplierSku),
    check("batch_damage_qty", sql`${t.qty} > 0`),
  ],
);

export const shortageKindEnum = pgEnum("shortage_kind", ["missing", "damaged"]);
export const shortageStatusEnum = pgEnum("shortage_status", ["open", "arrived", "refunded"]);

/**
 * Units an order line did not get at receiving (D-063 B5, D-064). Open until the supplier sends
 * them ("arrived") or staff confirm the partial refund ("refunded") after the 3 working days.
 */
export const shortages = pgTable(
  "shortages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    batchLineId: uuid("batch_line_id")
      .notNull()
      .references(() => batchLines.id),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => orderLines.id),
    damageId: uuid("damage_id").references(() => batchDamage.id),
    kind: shortageKindEnum("kind").notNull(),
    qty: integer("qty").notNull(),
    /** The supplier's last working day to send the units (Sofia date). */
    dueOn: date("due_on", { mode: "string" }).notNull(),
    status: shortageStatusEnum("status").notNull().default("open"),
    claimSentAt: timestamp("claim_sent_at", { withTimezone: true }),
    refundId: uuid("refund_id").references(() => refunds.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("shortages_line_kind_unique").on(t.batchLineId, t.kind),
    index("shortages_status_idx").on(t.status),
    index("shortages_order_idx").on(t.orderId),
    check("shortages_qty", sql`${t.qty} > 0`),
  ],
);

export const complaintDemandEnum = pgEnum("complaint_demand", [
  "repair",
  "replacement",
  "price_reduction",
  "refund",
]);
export const complaintStatusEnum = pgEnum("complaint_status", ["open", "resolved", "rejected"]);
export const complaintChannelEnum = pgEnum("complaint_channel", ["site", "email", "phone", "in_person"]);

/**
 * Complaints register (ЗЗП чл. 127, D-069): one number sequence (RK-0001), the day received, the
 * one-month deadline, what the customer asks for and the outcome. Rows are never deleted.
 */
export const complaints = pgTable(
  "complaints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity({ startWith: 1 }),
    orderId: uuid("order_id").references(() => orders.id),
    orderLineId: uuid("order_line_id").references(() => orderLines.id),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    product: text("product").notNull(),
    description: text("description").notNull(),
    demand: complaintDemandEnum("demand").notNull(),
    channel: complaintChannelEnum("channel").notNull(),
    locale: text("locale").$type<"bg" | "en" | "ro">().notNull().default("bg"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    status: complaintStatusEnum("status").notNull().default("open"),
    outcome: text("outcome"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    /** "customer" or "staff:<id>". */
    createdBy: text("created_by").notNull(),
    resolvedBy: text("resolved_by"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("complaints_seq_unique").on(t.seq),
    index("complaints_status_idx").on(t.status, t.dueOn),
    index("complaints_order_idx").on(t.orderId),
  ],
);

export const returnStatusEnum = pgEnum("return_status", ["requested", "received", "refunded", "rejected"]);
export const returnCourierEnum = pgEnum("return_courier", ["speedy", "econt", "boxnow"]);
export const returnDecisionEnum = pgEnum("return_decision", ["pending", "accepted", "refused"]);
export const returnDispositionEnum = pgEnum("return_disposition", ["to_supplier", "keep"]);

/**
 * Withdrawal within 14 days of delivery (ЗЗП чл. 50, D-064, D-070): the customer picks the units
 * and the courier and sends them to the hub at their own cost; staff check each line when the
 * parcel arrives; an admin confirms the refund. Own number sequence (RET-0001).
 */
export const returns = pgTable(
  "returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity({ startWith: 1 }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    status: returnStatusEnum("status").notNull().default("requested"),
    courier: returnCourierEnum("courier").notNull(),
    /** Optional — the customer need not give a reason. */
    reason: text("reason"),
    /** The money must be back within 14 days of the request (ЗЗП чл. 55). */
    refundDueOn: date("refund_due_on", { mode: "string" }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: text("closed_by"),
    refundId: uuid("refund_id").references(() => refunds.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("returns_seq_unique").on(t.seq),
    index("returns_order_idx").on(t.orderId),
    index("returns_status_idx").on(t.status),
  ],
);

export const returnLines = pgTable(
  "return_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => orderLines.id),
    qty: integer("qty").notNull(),
    decision: returnDecisionEnum("decision").notNull().default("pending"),
    /** Why a line was refused (e.g. a sealed album opened, ЗЗП чл. 57). */
    refuseReason: text("refuse_reason"),
    /** What happens to the goods: back to the supplier or kept (D-064). */
    disposition: returnDispositionEnum("disposition"),
  },
  (t) => [
    uniqueIndex("return_lines_return_line_unique").on(t.returnId, t.orderLineId),
    check("return_lines_qty", sql`${t.qty} > 0`),
  ],
);

/**
 * Order ratings (D-064, D-066, D-072): one per delivered order, 1–5 stars and an optional comment,
 * changeable for 30 days after delivery. Staff mark low ratings as handled with what they did.
 * Never filtered, never rewarded.
 */
export const orderRatings = pgTable(
  "order_ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    stars: integer("stars").notNull(),
    comment: text("comment"),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    handledBy: text("handled_by"),
    handledNote: text("handled_note"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("order_ratings_order_unique").on(t.orderId),
    index("order_ratings_stars_idx").on(t.stars),
    check("order_ratings_stars", sql`${t.stars} between 1 and 5`),
  ],
);

export const customerListKindEnum = pgEnum("customer_list_kind", ["wishlist", "owned", "follow"]);

/**
 * The customer's wishlist, collection ("Имам го") and followed groups (M3 part 2, D-077): product
 * slugs or group ids. Private — never shown to anyone else (minors rule). `lastAvailable` remembers
 * a wished product's availability, so "back in stock" is e-mailed once when it comes back.
 */
export const customerLists = pgTable(
  "customer_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    kind: customerListKindEnum("kind").notNull(),
    itemId: text("item_id").notNull(),
    lastAvailable: boolean("last_available"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("customer_lists_item_unique").on(t.customerId, t.kind, t.itemId),
    index("customer_lists_kind_idx").on(t.kind),
  ],
);

/** "Доведи приятел" (D-078): one personal code per customer aged 13+; staff can stop a code. */
export const referralCodes = pgTable(
  "referral_codes",
  {
    customerId: uuid("customer_id")
      .primaryKey()
      .references(() => customers.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("referral_codes_code_unique").on(t.code)],
);

/**
 * Who invited whom (one referrer per friend). The reward is given on the friend's first paid order
 * and taken back if that order is refunded in full (D-075); then the next paid order counts.
 */
export const referrals = pgTable(
  "referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referrerId: uuid("referrer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    friendId: uuid("friend_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    rewardOrderId: uuid("reward_order_id").references(() => orders.id),
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("referrals_friend_unique").on(t.friendId),
    index("referrals_referrer_idx").on(t.referrerId),
  ],
);

/** KUMMIE Club Drop (D-080, D-081): a ~72-hour members' event opened by a secret link. */
export const clubDrops = pgTable(
  "club_drops",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Secret part of the link sent to members with the "Club drops" opt-in. */
    token: text("token").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("club_drops_token_unique").on(t.token)],
);

/** The limited items of a drop: a fixed promo price in Kummies and a number of units. */
export const clubDropItems = pgTable(
  "club_drop_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dropId: uuid("drop_id")
      .notNull()
      .references(() => clubDrops.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => variants.id),
    kummiesPrice: integer("kummies_price").notNull(),
    unitLimit: integer("unit_limit").notNull(),
  },
  (t) => [
    uniqueIndex("club_drop_items_drop_variant_unique").on(t.dropId, t.variantId),
    check("club_drop_items_positive", sql`${t.kummiesPrice} > 0 and ${t.unitLimit} > 0`),
  ],
);

export const parcelStatusEnum = pgEnum("parcel_status", [
  "labelled",
  "handed_over",
  "out_for_delivery",
  "delivered",
  "exception",
  "cancelled",
]);

/** A parcel to the customer, created at the hub when the order is packed. */
export const parcels = pgTable(
  "parcels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    /** Our own delivery number, only when the owner set a range (D-134). */
    number: bigint("number", { mode: "number" }),
    carrier: text("carrier").notNull(),
    trackingNumber: text("tracking_number").notNull(),
    labelPdf: bytea("label_pdf").notNull(),
    weightGrams: integer("weight_grams").notNull(),
    status: parcelStatusEnum("status").notNull().default("labelled"),
    handedOverAt: timestamp("handed_over_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    lastTrackedAt: timestamp("last_tracked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("parcels_number_unique").on(t.number),
    uniqueIndex("parcels_tracking_unique").on(t.carrier, t.trackingNumber),
    index("parcels_order_idx").on(t.orderId),
    index("parcels_status_idx").on(t.status),
  ],
);

/** What is inside a parcel — an order can ship in parts (split shipments, D-073). */
export const parcelLines = pgTable(
  "parcel_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parcelId: uuid("parcel_id")
      .notNull()
      .references(() => parcels.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => orderLines.id),
    qty: integer("qty").notNull(),
  },
  (t) => [
    uniqueIndex("parcel_lines_parcel_line_unique").on(t.parcelId, t.orderLineId),
    index("parcel_lines_order_line_idx").on(t.orderLineId),
    check("parcel_lines_qty", sql`${t.qty} > 0`),
  ],
);

// ---------- Quarterly tombola (M3 part 4, D-080, D-084) ----------

/**
 * A free tombola: entries while it is open, then a random, recorded draw. The rules are fixed once
 * the first member has entered (`rulesVersion` is a hash of exactly the text people accepted).
 */
export const tombolas = pgTable(
  "tombolas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** One winner per prize, in this order. */
    prizes: jsonb("prizes").$type<Localized[]>().notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    /** The published draw date (staff press "Draw" from the close). */
    drawAt: timestamp("draw_at", { withTimezone: true }).notNull(),
    rules: jsonb("rules").$type<Localized>().notNull(),
    rulesVersion: text("rules_version").notNull(),
    drawnAt: timestamp("drawn_at", { withTimezone: true }),
    /** Random seed of the draw: with the entry numbers anyone can repeat the order. */
    drawSeed: text("draw_seed"),
    validEntries: integer("valid_entries"),
    drawnBy: uuid("drawn_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [
    check("tombolas_dates", sql`${t.closesAt} > ${t.opensAt} and ${t.drawAt} >= ${t.closesAt}`),
    index("tombolas_opens_idx").on(t.opensAt),
  ],
);

/** A member's entry: the rules version they accepted, when and from which IP. */
export const tombolaEntries = pgTable(
  "tombola_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Public entry number (winners are published by it). */
    number: bigint("number", { mode: "number" }).generatedAlwaysAsIdentity({ startWith: 1001 }),
    tombolaId: uuid("tombola_id")
      .notNull()
      .references(() => tombolas.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    rulesVersion: text("rules_version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
    ip: text("ip"),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    /** Place in the recorded draw order (valid entries only); 1..prizes are the winners. */
    drawRank: integer("draw_rank"),
  },
  (t) => [
    uniqueIndex("tombola_entries_member_unique").on(t.tombolaId, t.customerId),
    uniqueIndex("tombola_entries_number_unique").on(t.number),
    index("tombola_entries_customer_idx").on(t.customerId),
  ],
);

/**
 * A parent's consent for a minor's entry (GDPR Art. 8 "reasonable efforts"): the e-mail link,
 * then the declaration with name, time, IP and rules version; withdrawable. Latest row counts.
 */
export const tombolaParentConsents = pgTable(
  "tombola_parent_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => tombolaEntries.id, { onDelete: "cascade" }),
    parentEmail: text("parent_email").notNull(),
    tokenHash: text("token_hash").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    parentName: text("parent_name"),
    ip: text("ip"),
    rulesVersion: text("rules_version"),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("tombola_parent_consents_token_unique").on(t.tokenHash),
    index("tombola_parent_consents_entry_idx").on(t.entryId, t.requestedAt),
  ],
);

/**
 * Winners, one per prize. A forfeited prize (e.g. never confirmed) passes to the next place in the
 * recorded order. A minor's prize is confirmed by the parent from a new link.
 */
export const tombolaWinners = pgTable(
  "tombola_winners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tombolaId: uuid("tombola_id")
      .notNull()
      .references(() => tombolas.id, { onDelete: "cascade" }),
    prizeIndex: integer("prize_index").notNull(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => tombolaEntries.id),
    minor: boolean("minor").notNull(),
    forfeitedAt: timestamp("forfeited_at", { withTimezone: true }),
    /** Minors only: the parent's link to confirm the prize. */
    prizeTokenHash: text("prize_token_hash"),
    prizeConfirmedAt: timestamp("prize_confirmed_at", { withTimezone: true }),
    prizeConfirmIp: text("prize_confirm_ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tombola_winners_prize_unique")
      .on(t.tombolaId, t.prizeIndex)
      .where(sql`${t.forfeitedAt} is null`),
    uniqueIndex("tombola_winners_entry_unique").on(t.entryId),
    uniqueIndex("tombola_winners_token_unique").on(t.prizeTokenHash),
  ],
);

// ---------- Promo codes (M3 part 4, D-080, D-085) ----------

export const promoKindEnum = pgEnum("promo_kind", ["double_kummies", "double_value"]);

/**
 * A campaign code: "Двойни Kummies" or "Двойна стойност", valid between two moments, with an
 * optional total number of uses, one per customer or not, for all members or a list of e-mails.
 */
export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Upper case, A–Z, 0–9 and "-". */
    code: text("code").notNull(),
    kind: promoKindEnum("kind").notNull(),
    /** Internal note for staff (the campaign). */
    note: text("note").notNull().default(""),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** null: no limit. */
    totalUses: integer("total_uses"),
    onePerCustomer: boolean("one_per_customer").notNull().default(true),
    /** "Двойна стойност" only: the most the code may take off one order (null: no cap yet, D-086). */
    maxDiscountCents: integer("max_discount_cents"),
    /** Lower-case e-mails; null: every member. */
    audience: jsonb("audience").$type<string[] | null>(),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("promo_codes_code_unique").on(t.code),
    check("promo_codes_dates", sql`${t.endsAt} > ${t.startsAt}`),
    check("promo_codes_uses", sql`${t.totalUses} is null or ${t.totalUses} > 0`),
    check("promo_codes_cap", sql`${t.maxDiscountCents} is null or ${t.maxDiscountCents} >= 1000`),
  ],
);

// ---------- Articles: KUMMIE Magazine and Chingu Desk (M4 part 1, D-087, D-088) ----------

export const articleSectionEnum = pgEnum("article_section", ["magazine", "teen"]);
export const articleStatusEnum = pgEnum("article_status", ["draft", "published"]);

/**
 * One article in both languages (D-087). Live for readers when published and `publish_at` has
 * come. `skus` lists the products placed in the text (for "related articles" on product pages).
 */
export const articles = pgTable(
  "articles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    section: articleSectionEnum("section").notNull(),
    slugBg: text("slug_bg").notNull().default(""),
    slugEn: text("slug_en").notNull().default(""),
    title: jsonb("title").$type<Localized>().notNull().default({ bg: "", en: "" }),
    lead: jsonb("lead").$type<Localized>().notNull().default({ bg: "", en: "" }),
    body: jsonb("body").$type<Localized>().notNull().default({ bg: "", en: "" }),
    coverImageId: uuid("cover_image_id"),
    coverAlt: jsonb("cover_alt").$type<Localized>().notNull().default({ bg: "", en: "" }),
    skus: jsonb("skus").$type<string[]>().notNull().default([]),
    status: articleStatusEnum("status").notNull().default("draft"),
    publishAt: timestamp("publish_at", { withTimezone: true }),
    firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
    /** Sent back by a reviewer with a note (D-127); null when there is nothing to change. */
    review: jsonb("review").$type<Review>(),
    updatedBy: uuid("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("articles_slug_bg_unique")
      .on(t.section, t.slugBg)
      .where(sql`${t.slugBg} <> ''`),
    uniqueIndex("articles_slug_en_unique")
      .on(t.section, t.slugEn)
      .where(sql`${t.slugEn} <> ''`),
    index("articles_live_idx").on(t.section, t.status, t.publishAt),
  ],
);

/** Photos uploaded for an article (same pipeline as product photos: resized, no EXIF/GPS). */
export const articleImages = pgTable(
  "article_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("article_images_article_idx").on(t.articleId)],
);

/** Every save keeps the previous text (who changed what, and a way back). */
export const articleRevisions = pgTable(
  "article_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    staffId: uuid("staff_id").references(() => staffUsers.id),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("article_revisions_article_idx").on(t.articleId, t.at)],
);

/** Old addresses of published articles: they lead to the current one (permanent redirect). */
export const articleRedirects = pgTable(
  "article_redirects",
  {
    section: articleSectionEnum("section").notNull(),
    slug: text("slug").notNull(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.section, t.slug] })],
);

// ---------- Comeback calendar (M4 part 2, D-087) ----------

export const comebackKindEnum = pgEnum("comeback_kind", ["album", "single", "mv", "preorder"]);
export const comebackStatusEnum = pgEnum("comeback_status", ["draft", "published"]);

/**
 * A comeback entered by staff with its source (never invented). Publishing e-mails the group's
 * followers with "Comebacks" on, once; a later change of date or time sends one short correction.
 */
export const comebacks = pgTable(
  "comebacks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    kind: comebackKindEnum("kind").notNull(),
    title: jsonb("title").$type<Localized>().notNull(),
    date: date("date", { mode: "string" }).notNull(),
    /** "HH:MM" Bulgarian time, when known. */
    time: text("time"),
    sourceName: text("source_name").notNull(),
    sourceUrl: text("source_url").notNull(),
    status: comebackStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** Corrections sent after a change of date or time. */
    corrections: integer("corrections").notNull().default(0),
    updatedBy: uuid("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("comebacks_date_idx").on(t.status, t.date), index("comebacks_group_idx").on(t.groupId)],
);

// ---------- Concerts and tours (D14, D-129) ----------

export const tourStatusEnum = pgEnum("tour_status", ["draft", "review", "published"]);
export const concertStatusEnum = pgEnum("concert_status", CONCERT_STATUSES);
export const concertSourceEnum = pgEnum("concert_source", CONCERT_SOURCES);

const sourced = {
  sourceKind: concertSourceEnum("source_kind").notNull(),
  sourceUrl: text("source_url").notNull(),
  /** The day staff compared the entry with the source; required before publishing. */
  checkedOn: date("checked_on", { mode: "string" }),
};

/** A tour in Europe. Dates come only from official sources (CLAUDE.md). */
export const tours = pgTable(
  "tours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Page address; stays the same when the name changes. */
    slug: text("slug").notNull().unique(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id),
    name: jsonb("name").$type<Localized>().notNull(),
    description: jsonb("description").$type<Localized>(),
    /** Ticket prices in words, as the seller gives them. */
    prices: jsonb("prices").$type<Localized>(),
    ...sourced,
    status: tourStatusEnum("status").notNull().default("draft"),
    review: jsonb("review").$type<Review>(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** The dates as followers last heard them, so publishing again tells only what changed. */
    announced: jsonb("announced").$type<AnnouncedDate[]>(),
    /** E-mails about changes sent after publishing. */
    corrections: integer("corrections").notNull().default(0),
    updatedBy: uuid("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("tours_group_idx").on(t.groupId)],
);

export const tourDates = pgTable(
  "tour_dates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tourId: uuid("tour_id")
      .notNull()
      .references(() => tours.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    /** "HH:MM" local time, when known; the time zone follows the country. */
    time: text("time"),
    country: text("country").$type<ConcertCountry>().notNull(),
    city: jsonb("city").$type<Localized>().notNull(),
    venue: text("venue").notNull(),
    address: text("address").notNull().default(""),
    status: concertStatusEnum("status").notNull(),
    /** Official sellers only. */
    tickets: jsonb("tickets").$type<{ name: string; url: string }[]>().notNull().default([]),
    /** When sales open, Bulgarian time. */
    sales: jsonb("sales").$type<ConcertSale[]>().notNull().default([]),
    ...sourced,
    ...timestamps,
  },
  (t) => [index("tour_dates_date_idx").on(t.date), index("tour_dates_tour_idx").on(t.tourId)],
);

// ---------- Polls and quizzes in KUMMIE Magazine (M4 part 4, D-087, D-088) ----------

export const interactiveStatusEnum = pgEnum("interactive_status", ["draft", "published"]);

/** A Magazine poll: open from–to; members vote once (D-088). */
export const polls = pgTable(
  "polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question: jsonb("question").$type<Localized>().notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    status: interactiveStatusEnum("status").notNull().default("draft"),
    updatedBy: uuid("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [check("polls_dates", sql`${t.closesAt} > ${t.opensAt}`)],
);

/** The answers of a poll with their totals (only totals: who voted is kept apart from what). */
export const pollOptions = pgTable(
  "poll_options",
  {
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    label: jsonb("label").$type<Localized>().notNull(),
    votes: integer("votes").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.position] })],
);

/** That a member has voted in a poll (one vote each) — not which answer they chose. */
export const pollVoters = pgTable(
  "poll_voters",
  {
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.customerId] })],
);

/** A Magazine quiz; it runs in the reader's browser and nothing about the reader is stored. */
export const quizzes = pgTable("quizzes", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: jsonb("title").$type<Localized>().notNull().default({ bg: "", en: "" }),
  intro: jsonb("intro").$type<Localized>().notNull().default({ bg: "", en: "" }),
  questions: jsonb("questions")
    .$type<{ text: Localized; answers: { text: Localized; outcome: number }[] }[]>()
    .notNull()
    .default([]),
  outcomes: jsonb("outcomes")
    .$type<{ title: Localized; text: Localized; link: string }[]>()
    .notNull()
    .default([]),
  status: interactiveStatusEnum("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  updatedBy: uuid("updated_by").references(() => staffUsers.id),
  ...timestamps,
});
