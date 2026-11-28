"use client";

import type { OrderDetail } from "@kummie/contracts";
import { useState, type FormEvent } from "react";
import { commonErrorKey } from "@/lib/account";
import { useT } from "@/lib/locale";
import { shopApi } from "@/lib/shop";

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * "Оцени поръчката" (D-072): 1–5 stars and an optional comment, changeable for 30 days after
 * delivery. No reward and no pressure — the same invitation for every customer.
 */
export function RatingForm({
  order,
  orderKey,
  onChange,
}: {
  order: OrderDetail;
  orderKey: string | null;
  onChange: (order: OrderDetail) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState<number>(order.rating?.stars ?? 0);
  const [comment, setComment] = useState(order.rating?.comment ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (stars < 1) return;
    setError(null);
    setState("sending");
    try {
      onChange(await shopApi.rateOrder(order.id, { stars, comment: comment.trim() || null }, orderKey));
      setState("sent");
      setOpen(false);
    } catch (e) {
      setState("idle");
      setError(t(commonErrorKey(e)));
    }
  }

  if (!order.canRate && !order.rating) return null;
  return (
    <div className="panel">
      {order.rating && !open ? (
        <p>
          {t("order.yourRating", {
            stars: "★".repeat(order.rating.stars) + "☆".repeat(5 - order.rating.stars),
          })}
          {order.rating.comment ? <span className="muted"> — {order.rating.comment}</span> : null}
        </p>
      ) : null}
      {state === "sent" ? (
        <p className="notice" role="status">
          {t("order.rateThanks")}
        </p>
      ) : null}
      {open ? (
        <form className="stack" onSubmit={send}>
          <p className="muted">{t("order.rateLead")}</p>
          <fieldset className="fieldset">
            <legend>{t("order.rate")}</legend>
            <div className="row" role="radiogroup">
              {STARS.map((n) => (
                <label key={n} className="check" title={t("order.rateStars", { n })}>
                  <input type="radio" name="stars" checked={stars === n} onChange={() => setStars(n)} />
                  <span aria-hidden="true">{"★".repeat(n)}</span>
                  <span className="sr-only">{t("order.rateStars", { n })}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span>{t("order.rateComment")}</span>
            <textarea
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <div className="row">
            <button type="submit" className="btn" disabled={stars < 1 || state === "sending"}>
              {t("order.rateSend")}
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setOpen(false)}>
              {t("order.cancelNo")}
            </button>
          </div>
        </form>
      ) : order.canRate ? (
        <button type="button" className="btn btn--secondary" onClick={() => setOpen(true)}>
          {order.rating ? t("order.rateChange") : t("order.rate")}
        </button>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
