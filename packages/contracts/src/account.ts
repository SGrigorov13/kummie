import { z } from "zod";
import { SiteLocale } from "./catalogue";

// ---------- Customer accounts (M1 Task 4) ----------

export const AccountLocale = SiteLocale;
/** Countries we deliver to at launch (Poland follows ~1 month later). */
export const ShippingCountry = z.enum(["BG", "RO", "GR"]);
export type ShippingCountry = z.infer<typeof ShippingCountry>;

const email = z.string().trim().toLowerCase().email().max(200);
/** Customers: at least 10 characters, no composition rules (NIST 800-63B). */
export const CustomerPassword = z.string().min(10).max(200);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const SignUpRequest = z.object({
  email,
  password: CustomerPassword,
  name: z.string().trim().min(1).max(80),
  /** Age gate (A2): the date of birth decides whether the account is allowed and restricted. */
  birthDate: isoDay,
  locale: AccountLocale,
  /** Terms and the withdrawal information must be accepted to open an account. */
  acceptTerms: z.literal(true),
  /** "Доведи приятел": the code from the friend's link or QR code (D-078). */
  referralCode: z.string().trim().max(20).optional(),
});
export type SignUpRequest = z.infer<typeof SignUpRequest>;

/** Sign-up never says whether the e-mail already exists: the next step is always "check your e-mail". */
export const SignUpResponse = z.object({ status: z.literal("check_email") });

export const SignInRequest = z.object({ email, password: z.string().min(1).max(200) });
export const EmailRequest = z.object({ email, locale: AccountLocale.optional() });
export const TokenRequest = z.object({ token: z.string().min(20).max(200) });
export const ResetPasswordRequest = z.object({
  token: z.string().min(20).max(200),
  password: CustomerPassword,
});

export const Account = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  locale: AccountLocale,
  birthDate: isoDay,
  /** Under 18 today: no personalised advertising, no public profile, no tombola without consent. */
  minor: z.boolean(),
  createdAt: z.string(),
});
export type Account = z.infer<typeof Account>;

export const ProfileUpdate = z.object({
  name: z.string().trim().min(1).max(80),
  locale: AccountLocale,
});
export type ProfileUpdate = z.infer<typeof ProfileUpdate>;

export const AddressInput = z.object({
  name: z.string().trim().min(1).max(120),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).nullable(),
  city: z.string().trim().min(1).max(100),
  postcode: z.string().trim().min(3).max(12),
  country: ShippingCountry,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{6,20}$/),
  isDefault: z.boolean(),
});
export type AddressInput = z.infer<typeof AddressInput>;

export const Address = AddressInput.extend({ id: z.string() });
export type Address = z.infer<typeof Address>;
export const AddressList = z.object({ items: z.array(Address) });

/**
 * The four separate notification opt-ins (CLAUDE.md). Order-status e-mails are transactional and
 * always sent; `orderStatus` covers push/in-app order updates only. All start switched off.
 */
export const NotificationPrefs = z.object({
  comebacks: z.boolean(),
  restocks: z.boolean(),
  orderStatus: z.boolean(),
  clubDrops: z.boolean(),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefs>;

export const Preferences = z.object({
  notifications: NotificationPrefs,
  /** Always false for under-18 accounts; the API refuses to switch it on. */
  personalisedAds: z.boolean(),
});
export type Preferences = z.infer<typeof Preferences>;

export const DeleteAccountRequest = z.object({ password: z.string().min(1).max(200) });

// ---------- Kummies in the account (M3 part 1, D-075) ----------

export const KummiesAccount = z.object({
  balance: z.number().int(),
  /** Euro value of the usable balance in whole blocks of 100 (100 = €5). */
  usableCents: z.number().int(),
  nextExpiry: z.object({ count: z.number().int(), validUntil: z.iso.date() }).nullable(),
  /** Newest first: earned, spent, returned, taken back, expired. */
  history: z.array(
    z.object({
      kind: z.enum(["earn", "spend", "expire", "revoke", "adjust", "restore", "referral"]),
      amount: z.number().int(),
      day: z.iso.date(),
      orderNumber: z.string().nullable(),
      validUntil: z.iso.date().nullable(),
    }),
  ),
});
export type KummiesAccount = z.infer<typeof KummiesAccount>;

// ---------- Wishlist, collection, followed groups (M3 part 2, D-077) ----------

const ListItem = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const CustomerLists = z.object({
  /** Product addresses (slugs). */
  wishlist: z.array(ListItem).max(500),
  /** "Имам го": product slugs. */
  owned: z.array(ListItem).max(500),
  /** Group ids. */
  follows: z.array(ListItem).max(500),
});
export type CustomerLists = z.infer<typeof CustomerLists>;
export const ListKindParam = z.enum(["wishlist", "owned", "follow"]);

// ---------- "Доведи приятел" (M3 part 3, D-078) ----------

export const ReferralInfo = z.object({
  /** False under 13 (D-075): no code is shown. */
  eligible: z.boolean(),
  code: z.string().nullable(),
  link: z.string().nullable(),
  /** The link as a QR code (SVG markup). */
  qrSvg: z.string().nullable(),
  /** Stopped by staff. */
  active: z.boolean(),
  invited: z.number().int(),
  rewarded: z.number().int(),
  /** The reward scheme (D-079): from `orderFromCents` → `firstKummies`, +`stepKummies` per €30. */
  reward: z.object({
    orderFromCents: z.number().int(),
    firstKummies: z.number().int(),
    stepKummies: z.number().int(),
    stepCents: z.number().int(),
  }),
});
export type ReferralInfo = z.infer<typeof ReferralInfo>;

export const AdminReferrer = z.object({
  customerId: z.string(),
  name: z.string(),
  email: z.string(),
  code: z.string(),
  active: z.boolean(),
  invited: z.number().int(),
  rewarded: z.number().int(),
  /** Friends rewarded in the last 30 days (to spot abuse). */
  rewardedLast30: z.number().int(),
});
export const AdminReferrerList = z.object({ items: z.array(AdminReferrer) });
export type AdminReferrerList = z.infer<typeof AdminReferrerList>;
