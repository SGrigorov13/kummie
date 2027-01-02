import { t, type MessageKey } from "@kummie/i18n";
import type { Locale } from "@kummie/core";

const STEPS: readonly MessageKey[] = ["cart", "steps.details", "steps.pay"];

/** "Количка · Данни и доставка · Плащане" above the cart (1) and checkout (2). */
export function OrderSteps({ current, locale }: { current: 1 | 2; locale: Locale }) {
  return (
    <ol className="steps steps--row" aria-label={t(locale, "steps.label")}>
      {STEPS.map((key, i) => (
        <li
          key={key}
          className={i + 1 < current ? "steps__item steps__item--done" : "steps__item"}
          aria-current={i + 1 === current ? "step" : undefined}
        >
          <span className="steps__n" aria-hidden="true">
            {i + 1 < current ? "✓" : i + 1}
          </span>
          <span>{t(locale, key)}</span>
        </li>
      ))}
    </ol>
  );
}
