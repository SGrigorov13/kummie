import { DOCUMENT_SERIES, OWN_SERIES } from "@kummie/core";
import { z } from "zod";
import { ShippingCountry } from "./account";
import { Country, Localized, Sourcing } from "./catalogue";

// ---------- Staff authentication (password + mandatory TOTP 2FA) ----------

export const StaffRole = z.enum(["admin", "hub", "content"]);
export type StaffRole = z.infer<typeof StaffRole>;

export const Staff = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: StaffRole,
});
export type Staff = z.infer<typeof Staff>;

export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

/** After the password: either enter the 6-digit code, or set up 2FA first (first login). */
export const LoginResponse = z.discriminatedUnion("step", [
  z.object({ step: z.literal("totp"), challenge: z.string() }),
  z.object({ step: z.literal("enroll"), challenge: z.string(), secret: z.string(), otpauthUrl: z.string() }),
]);
export type LoginResponse = z.infer<typeof LoginResponse>;

export const TotpRequest = z.object({
  challenge: z.string().min(10),
  code: z.string().regex(/^\d{6}$/),
});

export const OkResponse = z.object({ ok: z.literal(true) });

// ---------- Company settings (A4, A5, A12, A15) ----------

const optionalText = z.string().trim().max(300).nullable();

const DayRange = z
  .object({ min: z.number().int().min(0).max(30), max: z.number().int().min(0).max(30) })
  .refine((r) => r.min <= r.max, { message: "min ≤ max" });

export const CompanySettings = z.object({
  legalName: optionalText,
  eik: z
    .string()
    .trim()
    .regex(/^\d{9}(\d{4})?$/, "ЕИК has 9 or 13 digits")
    .nullable(),
  vatNumber: z
    .string()
    .trim()
    .regex(/^BG\d{9,10}$/, "VAT number looks like BG123456789")
    .nullable(),
  registeredAddress: optionalText,
  contactEmail: z.string().trim().email().nullable(),
  contactPhone: optionalText,
  iban: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/, "IBAN without spaces")
    .nullable(),
  /** Default EU responsible person for KUMMIE Originals (GPSR). */
  euResponsiblePerson: optionalText,
  /** ISO date the voluntary OSS registration takes effect (A12). */
  ossEffectiveFrom: z.iso.date().nullable(),
  /** НАП e-shop registration (Приложение № 33): RF number shown in receipt QR codes. */
  napRfNumber: optionalText,
  /** НАП unique e-shop number used in the monthly audit XML. */
  napEShopNumber: optionalText,
  napRegisteredOn: z.iso.date().nullable(),
  /** Delivery fee per country in cents incl. VAT (A5). */
  deliveryFeesCents: z.object({
    BG: z.number().int().min(0),
    RO: z.number().int().min(0),
    GR: z.number().int().min(0),
  }),
  /** Days after payment in which a customer may still ask for an invoice (D-067). */
  invoiceRequestDays: z.number().int().min(0).max(90).default(5),
  /** Courier working days to each country, for the delivery estimate (D-071). */
  courierDays: z
    .object({ BG: DayRange, RO: DayRange, GR: DayRange })
    .default({ BG: { min: 1, max: 2 }, RO: { min: 2, max: 4 }, GR: { min: 2, max: 5 } }),
  /** Markets open for orders (D-102): Bulgaria and Romania at launch; Greece from February 2027. */
  markets: z.array(ShippingCountry).min(1).default(["BG", "RO"]),
});
export type CompanySettings = z.infer<typeof CompanySettings>;

export const EMPTY_COMPANY_SETTINGS: CompanySettings = {
  legalName: null,
  eik: null,
  vatNumber: null,
  registeredAddress: null,
  contactEmail: null,
  contactPhone: null,
  iban: null,
  euResponsiblePerson: null,
  ossEffectiveFrom: null,
  napRfNumber: null,
  napEShopNumber: null,
  napRegisteredOn: null,
  deliveryFeesCents: { BG: 490, RO: 490, GR: 490 },
  invoiceRequestDays: 5,
  courierDays: { BG: { min: 1, max: 2 }, RO: { min: 2, max: 4 }, GR: { min: 2, max: 5 } },
  markets: ["BG", "RO"],
};

// ---------- Document numbering ranges (D-067) ----------

export const DocumentSeries = z.enum(DOCUMENT_SERIES);
export type DocumentSeries = z.infer<typeof DocumentSeries>;
/** The document series and our own numbers of orders, deliveries and return orders (D-134). */
export const NumberSeries = z.enum([...DOCUMENT_SERIES, ...OWN_SERIES]);
export type NumberSeries = z.infer<typeof NumberSeries>;

/** One numbering series as the admin sees it. After its first number only the end can move. */
export const NumberingSeries = z.object({
  series: NumberSeries,
  firstNumber: z.number().int().nullable(),
  endNumber: z.number().int().nullable(),
  /** Last number issued; null before the first document. */
  lastIssued: z.number().int().nullable(),
  /** Numbers left in the range. */
  remaining: z.number().int(),
  locked: z.boolean(),
  /** Without its own range the numbers come from this series (D-131). */
  sharedWith: DocumentSeries.nullable(),
});
export type NumberingSeries = z.infer<typeof NumberingSeries>;
export const NumberingList = z.object({ items: z.array(NumberingSeries) });
export type NumberingList = z.infer<typeof NumberingList>;

const DocNumber = z.number().int().min(1).max(9_999_999_999);
export const NumberingRangeInput = z
  .object({ firstNumber: DocNumber, endNumber: DocNumber })
  .refine((r) => r.firstNumber <= r.endNumber, { message: "The range ends before it starts" });
export type NumberingRangeInput = z.infer<typeof NumberingRangeInput>;

// ---------- Products in admin ----------

export const ProductStatus = z.enum(["draft", "published", "archived"]);
export const EditableState = z.enum(["NEW_DROP", "IN_STOCK_EU", "PRE_ORDER"]);
export const ComplianceField = z.enum([
  "title",
  "sourcing",
  "version",
  "price",
  "dispatchEstimate",
  "deliveryRegions",
  "manufacturer",
  "euResponsiblePerson",
  "safety",
  "returnExceptions",
  "supplierOffer",
]);

export const AdminVariant = z.object({
  id: z.string().optional(),
  version: z.string().trim().max(200),
  sku: z
    .string()
    .trim()
    .regex(/^[A-Z0-9-]{2,40}$/, "SKU: capital letters, digits and dashes"),
  priceCents: z.number().int().min(0),
  active: z.boolean(),
});

export const AdminCompliance = z.object({
  dispatchEstimate: Localized,
  deliveryRegions: z.array(Country),
  manufacturer: z.string().trim().max(300),
  euResponsiblePerson: z.string().trim().max(300),
  safetyInfo: Localized.nullable(),
  warnings: z.array(Localized),
  safetyNone: z.boolean(),
  returnExceptions: z.array(Localized),
  returnExceptionsNone: z.boolean(),
});

/** What staff can edit. A draft may be incomplete; only publishing runs the GPSR gate. */
export const ProductInput = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,80}$/, "slug: lower-case letters, digits and dashes"),
  title: z.string().trim().max(200),
  summary: Localized,
  subcategoryId: z.string().min(1),
  groupId: z.string().nullable(),
  sourcing: Sourcing,
  state: EditableState.nullable(),
  isLimited: z.boolean(),
  /** Exclusive Exchange: only for Kummies, members only (D-080). */
  exchangeOnly: z.boolean().default(false),
  /** Pre-orders: the day the product comes out. */
  releaseDate: z.iso.date().nullable().default(null),
  variants: z.array(AdminVariant).max(50),
  compliance: AdminCompliance,
});
export type ProductInput = z.infer<typeof ProductInput>;

export const AdminProduct = ProductInput.extend({
  id: z.string(),
  status: ProductStatus,
  isDemo: z.boolean(),
  updatedAt: z.string(),
  /** What still blocks publishing (empty = can be published). */
  missing: z.array(ComplianceField),
});
export type AdminProduct = z.infer<typeof AdminProduct>;

export const AdminProductSummary = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  status: ProductStatus,
  sourcing: Sourcing,
  isDemo: z.boolean(),
  priceCents: z.number().int().nullable(),
  missingCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
});
export const AdminProductList = z.object({ items: z.array(AdminProductSummary) });

export const AdminProductListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: ProductStatus.optional(),
});

export const IdParams = z.object({ id: z.string().uuid() });

export const PublishBlocked = z.object({
  error: z.literal("publish_blocked"),
  message: z.string(),
  missing: z.array(ComplianceField),
});

// ---------- Product import from a file (CSV template) ----------

export const ProductImportRequest = z.object({
  /** The CSV text (UTF-8; the admin decodes windows-1251 files from Excel before sending). */
  csv: z.string().min(1).max(5_000_000),
  /** true: only check and report; false: import everything or nothing. */
  dryRun: z.boolean(),
});

export const ImportIssueCode = z.enum([
  "missing_column",
  "unknown_column",
  "required",
  "invalid_value",
  "bad_slug",
  "bad_sku",
  "bad_price",
  "unknown_subcategory",
  "unknown_group",
  "unknown_region",
  "duplicate_sku",
  "sku_of_other_product",
  "conflicting_value",
  "missing_translation",
  "too_many_rows",
  "empty_file",
]);
export type ImportIssueCode = z.infer<typeof ImportIssueCode>;

export const ImportIssue = z.object({
  /** Line in the file (1 = header). */
  line: z.number().int(),
  column: z.string().nullable(),
  code: ImportIssueCode,
  value: z.string().nullable(),
});
export type ImportIssue = z.infer<typeof ImportIssue>;

export const ProductImportReport = z.object({
  applied: z.boolean(),
  products: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      action: z.enum(["create", "update"]),
      variants: z.number().int(),
      /** The file asked to publish it. */
      publish: z.boolean(),
      /** GPSR fields still missing: the product stays a draft until they are filled. */
      missing: z.array(ComplianceField),
      status: z.enum(["draft", "published", "archived"]).nullable(),
    }),
  ),
  issues: z.array(ImportIssue),
});
export type ProductImportReport = z.infer<typeof ProductImportReport>;

// ---------- Go-live gate (M1 Task 13) ----------

export const LegalPageId = z.enum(["terms", "withdrawal", "returns", "guarantee", "privacy", "complaints"]);
export const GoLiveConditionId = z.enum(["company", "oss", "nap", "payment", "email", "legal", "delivery"]);
export const NapUpdateKind = z.enum([
  "payment_provider",
  "vpos_terminal",
  "domain",
  "hosting",
  "closing",
  "other",
]);

export const NapUpdate = z.object({
  id: z.string(),
  kind: NapUpdateKind,
  changedOn: z.iso.date(),
  dueOn: z.iso.date(),
  /** Days left until the 7-day deadline; negative when late. */
  daysLeft: z.number().int(),
  note: z.string().nullable(),
  submittedOn: z.iso.date().nullable(),
});
export type NapUpdate = z.infer<typeof NapUpdate>;

export const SalesReadiness = z.object({
  /** The sales switch (off by default). */
  enabled: z.boolean(),
  /** What checkout does right now: test payments, real payments or nothing. */
  mode: z.enum(["test", "live", "closed"]),
  canEnable: z.boolean(),
  conditions: z.array(z.object({ id: GoLiveConditionId, ok: z.boolean(), missing: z.array(z.string()) })),
  legalApproved: z.record(LegalPageId, z.iso.date().nullable()),
  napUpdates: z.array(NapUpdate),
  changedAt: z.string().nullable(),
  /** "Магазинът е скрит" (D-103), separate from the sales switch. */
  shopHidden: z.boolean(),
  shopHiddenChangedAt: z.string().nullable(),
});
export type SalesReadiness = z.infer<typeof SalesReadiness>;

export const SalesSwitch = z.object({ enabled: z.boolean() });
export const ShopVisibilitySwitch = z.object({ hidden: z.boolean() });
export const LegalApproval = z.object({ page: LegalPageId, approved: z.boolean() });
export const NapUpdateInput = z.object({
  kind: NapUpdateKind,
  changedOn: z.iso.date(),
  note: z.string().trim().max(300).nullable(),
});
/** Product photos in the editor (D-061). */
export const AdminImage = z.object({
  id: z.string(),
  url: z.string(),
  thumbUrl: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: Localized,
  position: z.number().int(),
});
export type AdminImage = z.infer<typeof AdminImage>;
export const AdminImageList = z.object({ items: z.array(AdminImage) });
export type AdminImageList = z.infer<typeof AdminImageList>;
export const ImageAltInput = z.object({
  alt: z.object({
    bg: z.string().trim().max(200),
    en: z.string().trim().max(200),
    ro: z.string().trim().max(200).optional(),
  }),
});
export type ImageAltInput = z.infer<typeof ImageAltInput>;
export const ImageOrderInput = z.object({ ids: z.array(z.string().uuid()).min(1).max(30) });
export type ImageOrderInput = z.infer<typeof ImageOrderInput>;
