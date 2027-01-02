import { Star } from "@kummie/brand/react";
import type { ArticleSummary, Comeback, ConcertDate, HeroCard, ProductCard } from "@kummie/contracts";
import {
  contentLocale,
  localized,
  formatMoneyShort,
  REFERRAL_FIRST_KUMMIES,
  REFERRAL_ORDER_FROM_CENTS,
  REFERRAL_STEP_CENTS,
  REFERRAL_STEP_KUMMIES,
  type Locale,
} from "@kummie/core";
import { t } from "@kummie/i18n";
import Link from "next/link";
import { href } from "@/lib/paths";
import { Price } from "./Price";
import { ProductPhoto } from "./ProductShot";
import { ReferFriends } from "./ReferFriends";
import { ReferLink } from "./ReferLink";
import { ShopOnly } from "./ShopOnly";
import { LangTag } from "./StaffText";

/** Card width: about a third of the collage, most of the screen on a phone. */
const HERO_SIZES = "(min-width: 768px) 260px, 72vw";

function ReferralCard({ card, locale }: { card: Extract<HeroCard, { kind: "referral" }>; locale: Locale }) {
  return (
    <ReferLink className="hero-card hero-card--referral">
      <span className="hero-card__media">
        {card.image ? (
          <ProductPhoto
            image={card.image}
            locale={locale}
            sizes={HERO_SIZES}
            eager
            className="hero-card__photo"
          />
        ) : (
          <ReferFriends className="hero-card__photo" />
        )}
        <span className="star-badge">
          <Star className="star-badge__star" />
          <span className="star-badge__text">
            {t(locale, "home.refer.badge", { n: REFERRAL_FIRST_KUMMIES })}
          </span>
        </span>
      </span>
      <span className="hero-card__body">
        <strong className="hero-card__title">{card.text ?? t(locale, "home.refer.title")}</strong>
        {/* The conditions always stay, whatever the text above says. */}
        <span className="hero-card__note">
          {t(locale, "home.refer.terms", {
            first: REFERRAL_FIRST_KUMMIES,
            from: formatMoneyShort(REFERRAL_ORDER_FROM_CENTS, locale),
            step: REFERRAL_STEP_KUMMIES,
            stepAmount: formatMoneyShort(REFERRAL_STEP_CENTS, locale),
          })}
        </span>
      </span>
    </ReferLink>
  );
}

/** Photos only of KUMMIE's own products; official albums and merch are a brand card with text. */
function PickCard({
  product,
  available,
  locale,
}: {
  product: ProductCard;
  available: boolean;
  locale: Locale;
}) {
  const photo = product.sourcing === "KUMMIE_ORIGINAL" ? product.image : null;
  return (
    <ShopOnly>
      <Link className="hero-card hero-card--pick" href={href(locale, `/shop/${product.slug}`)}>
        <span className="hero-card__media">
          {photo ? (
            <ProductPhoto
              image={photo}
              locale={locale}
              sizes={HERO_SIZES}
              eager
              className="hero-card__photo"
            />
          ) : (
            <Star className="hero-card__star" />
          )}
        </span>
        <span className="hero-card__body">
          <span className="label">{t(locale, "home.pick")}</span>
          <strong className="hero-card__title">{product.title}</strong>
          <Price
            cents={product.priceCents}
            locale={locale}
            kummiesOnly={product.exchangeOnly}
            from={product.priceVaries}
          />
          <span className="hero-card__note">
            {t(locale, available ? "home.pick.available" : "shop.outOfStock")}
          </span>
        </span>
      </Link>
    </ShopOnly>
  );
}

function EventCard({ event, locale }: { event: Comeback; locale: Locale }) {
  const [year, month, day] = event.date.split("-");
  return (
    <Link className="hero-card hero-card--event" href={href(locale, "/calendar")}>
      <span className="label">{t(locale, "home.event")}</span>
      <time className="hero-card__date" dateTime={event.date}>
        <span>
          {day}.{month}
        </span>
        <small>{year}</small>
      </time>
      <span className="hero-card__body">
        <strong className="hero-card__title">{event.groupName}</strong>
        <span lang={contentLocale(locale)}>{event.title}</span>
        <span className="hero-card__note">
          {t(locale, `comeback.kind.${event.kind}`)} ·{" "}
          {t(locale, "comeback.source", { source: event.sourceName })}
        </span>
      </span>
    </Link>
  );
}

function ConcertCard({ concert, locale }: { concert: ConcertDate; locale: Locale }) {
  const [year, month, day] = concert.date.split("-");
  const tour = localized(concert.tourName, locale);
  return (
    <Link className="hero-card hero-card--event" href={href(locale, `/concerts/${concert.tourSlug}`)}>
      <span className="label">{t(locale, "home.event")}</span>
      <time className="hero-card__date" dateTime={concert.date}>
        <span>
          {day}.{month}
        </span>
        <small>{year}</small>
      </time>
      <span className="hero-card__body">
        <strong className="hero-card__title">{concert.groupName}</strong>
        <span lang={tour.lang}>{tour.text}</span>
        <span>
          {localized(concert.city, locale).text}, {t(locale, `country.${concert.country}`)}
        </span>
        <span className="hero-card__note">
          {t(locale, "home.event.concert")} · {t(locale, `concert.status.${concert.status}`)}
        </span>
      </span>
    </Link>
  );
}

function ArticleCard({ article, locale }: { article: ArticleSummary; locale: Locale }) {
  return (
    <Link className="hero-card hero-card--article" href={href(locale, `/magazine/${article.slug}`)}>
      <span className="hero-card__media">
        {article.cover ? (
          <ProductPhoto
            image={article.cover}
            locale={locale}
            sizes={HERO_SIZES}
            className="hero-card__photo"
          />
        ) : (
          <Star className="hero-card__star" />
        )}
      </span>
      <span className="hero-card__body">
        <span className="label">{t(locale, "magazine")}</span>
        <strong className="hero-card__title" lang={contentLocale(locale)}>
          {article.title}
        </strong>
        {contentLocale(locale) === locale ? null : <LangTag locale={locale} />}
      </span>
    </Link>
  );
}

/**
 * The hero collage (D-114): three cards in front of the brand star. "Доведи приятел" comes first in
 * the markup, so it is the first one on a phone; on a wide screen it stands in the middle, in front.
 * No timers and no artist pictures.
 */
export function HeroCards({ cards, locale }: { cards: readonly HeroCard[]; locale: Locale }) {
  const at = cards.findIndex((c) => c.kind === "referral");
  const middle = cards[at];
  const sides = [
    { side: "left", card: at > 0 ? cards[0] : undefined },
    { side: "right", card: cards[at + 1] },
  ] as const;
  return (
    <div className="collage">
      <Star className="collage__star" />
      <ul className="collage__cards" aria-label={t(locale, "home.cards")}>
        {middle?.kind === "referral" ? (
          <li className="collage__middle">
            <ReferralCard card={middle} locale={locale} />
          </li>
        ) : null}
        {sides.map(({ side, card }) =>
          card && card.kind !== "referral" ? (
            <li key={side} className={`collage__${side}`}>
              {card.kind === "product" ? (
                <PickCard product={card.product} available={card.available} locale={locale} />
              ) : card.kind === "event" ? (
                <EventCard event={card.event} locale={locale} />
              ) : card.kind === "concert" ? (
                <ConcertCard concert={card.concert} locale={locale} />
              ) : (
                <ArticleCard article={card.article} locale={locale} />
              )}
            </li>
          ) : null,
        )}
      </ul>
    </div>
  );
}
