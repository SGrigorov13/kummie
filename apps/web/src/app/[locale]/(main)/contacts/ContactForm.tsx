"use client";

import { CONTACT_TOPICS, type ContactTopic } from "@kummie/contracts";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/Field";
import { accountApi, statusOf } from "@/lib/account";
import { useLocale, useT } from "@/lib/locale";

/** "Пиши ни" (D-128): name, e-mail, topic and message, sent to the shop's contact e-mail. */
export function ContactForm() {
  const t = useT();
  const locale = useLocale();
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [topic, setTopic] = useState<ContactTopic>("question");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  async function send(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setState("sending");
    try {
      await accountApi.contact({ ...form, topic, locale });
      setState("sent");
    } catch (e) {
      setState("idle");
      setError(t(statusOf(e) === 429 ? "contact.tooMany" : "auth.error"));
    }
  }

  if (state === "sent")
    return (
      <p className="notice" role="status">
        {t("contact.sent", { email: form.email.trim() })}
      </p>
    );

  return (
    <form className="panel stack" onSubmit={send}>
      <Field
        id="contact-name"
        label={t("contact.name")}
        autoComplete="name"
        required
        maxLength={80}
        value={form.name}
        onChange={(e) => set({ name: e.target.value })}
      />
      <Field
        id="contact-email"
        label={t("contact.email")}
        type="email"
        autoComplete="email"
        required
        maxLength={200}
        value={form.email}
        onChange={(e) => set({ email: e.target.value })}
      />
      <div className="field">
        <label htmlFor="contact-topic">{t("contact.topic")}</label>
        <select
          id="contact-topic"
          value={topic}
          onChange={(e) => setTopic(CONTACT_TOPICS.find((x) => x === e.target.value) ?? "question")}
        >
          {CONTACT_TOPICS.map((x) => (
            <option key={x} value={x}>
              {t(`contact.topic.${x}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="contact-message">{t("contact.message")}</label>
        <textarea
          id="contact-message"
          required
          minLength={10}
          maxLength={3000}
          rows={6}
          value={form.message}
          onChange={(e) => set({ message: e.target.value })}
        />
      </div>
      <div hidden>
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={(e) => set({ website: e.target.value })}
        />
      </div>
      <p className="muted">
        {t("contact.privacyNote")} <Link href={`/${locale}/legal/privacy`}>{t("privacy")}</Link>
      </p>
      {error ? <p role="alert">{error}</p> : null}
      <div>
        <button type="submit" className="btn" disabled={state === "sending"}>
          {t("contact.send")}
        </button>
      </div>
    </form>
  );
}
