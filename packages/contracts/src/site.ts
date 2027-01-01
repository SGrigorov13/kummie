import { z } from "zod";
import { ShippingCountry } from "./account";

/**
 * Public trader information (ЗЗП, Н-18) and the delivery terms, shown on the "Данни за търговеца"
 * and "Плащане и доставка" pages. Everything comes from Admin → Фирма (A4, A5); empty until filled.
 */
export const TraderInfo = z.object({
  legalName: z.string().nullable(),
  eik: z.string().nullable(),
  vatNumber: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  /** Number НАП gave the e-shop (Приложение № 33). */
  eShopNumber: z.string().nullable(),
  /** What checkout does: test payments before go-live, real ones after, or nothing. */
  salesMode: z.enum(["test", "live", "closed"]),
  /** The shop is hidden (D-103): no catalogue, prices, cart or checkout anywhere on the site. */
  shopHidden: z.boolean(),
  /** Markets open for orders, in the fixed order (D-102). */
  markets: z.array(ShippingCountry),
  delivery: z.object({
    /** Per open market: the fee and the goods value from which delivery is free (D-093). */
    fees: z.array(
      z.object({ country: ShippingCountry, feeCents: z.number().int(), freeFromCents: z.number().int() }),
    ),
  }),
});
export type TraderInfo = z.infer<typeof TraderInfo>;
