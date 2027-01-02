import { t } from "@kummie/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NotFoundView } from "@/components/NotFoundView";
import { OrderSteps } from "@/components/OrderSteps";
import { ShopOnly } from "@/components/ShopOnly";
import { isShopHidden } from "@/lib/catalogue-server";
import { localeParam } from "@/lib/paths";
import { CheckoutView } from "./CheckoutView";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: t(localeParam((await params).locale), "shop.checkoutTitle"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: Props) {
  if (await isShopHidden()) notFound();
  const locale = localeParam((await params).locale);
  return (
    <ShopOnly fallback={<NotFoundView />}>
      <div className="wrap section">
        <OrderSteps current={2} locale={locale} />
        <h1>{t(locale, "shop.checkoutTitle")}</h1>
        <CheckoutView />
      </div>
    </ShopOnly>
  );
}
