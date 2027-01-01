import { contentLocale, localized, type Locale, type Localized } from "@kummie/core";
import { t } from "@kummie/i18n";

/** "EN" next to a text that has no Romanian version yet (D-115); read out as "(în engleză)". */
export function LangTag({ locale }: { locale: Locale }) {
  return (
    <span className="lang-tag" lang={locale}>
      <span aria-hidden="true">EN</span>
      <span className="sr-only">({t(locale, "langNote.tag")})</span>
    </span>
  );
}

/** Text written by staff, in the visitor's language or in English with a visible label. */
export function StaffText({ value, locale }: { value: Localized; locale: Locale }) {
  const { text, lang } = localized(value, locale);
  if (lang === locale || !text) return text;
  return (
    <>
      <span lang={lang}>{text}</span> <LangTag locale={locale} />
    </>
  );
}

/** One note above a block that stays in English on the Romanian site: Magazine, Teen, polls (D-115). */
export function ContentLangNote({ locale }: { locale: Locale }) {
  return contentLocale(locale) === locale ? null : (
    <p className="lang-note">
      <LangTag locale={locale} /> {t(locale, "langNote.section")}
    </p>
  );
}
