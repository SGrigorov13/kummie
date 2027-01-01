"use client";

import { INSTALL_SNOOZE_DAYS, installReason, tabBarHiddenOn } from "@kummie/core";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useDemoStore } from "@/lib/demo-store";
import {
  askBrowserToInstall,
  countVisit,
  readInstallState,
  saveInstallState,
  useInstallWay,
} from "@/lib/install";
import { useT } from "@/lib/locale";
import { CloseIcon, LineIcon } from "./Icons";
import { Sheet } from "./Sheet";

const IOS_STEPS = [
  { text: "install.ios1", icon: "share" },
  { text: "install.ios2", icon: "plus" },
  { text: "install.ios3", icon: "check" },
] as const;

function IosSteps() {
  const t = useT();
  return (
    <ol className="ios-steps">
      {IOS_STEPS.map(({ text, icon }, i) => (
        <li key={text}>
          <span className="ios-steps__n" aria-hidden="true">
            {i + 1}
          </span>
          <span>{t(text)}</span>
          <LineIcon name={icon} />
        </li>
      ))}
    </ol>
  );
}

/**
 * "KUMMIE на началния екран" (MSG-011): a card above the phone's bottom bar on the second visit and
 * after the first order, once each. Only in the (main) layout, so never on Teen.
 */
export function InstallInvite() {
  const t = useT();
  const pathname = usePathname();
  const { state, hydrated } = useDemoStore();
  const cookiesAnswered = hydrated && state.cookies !== "unknown";
  const way = useInstallWay();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (cookiesAnswered) countVisit();
  }, [cookiesAnswered]);

  useEffect(() => {
    if (open || (way !== "prompt" && way !== "safari")) return;
    // A moment after the page is there, and only on a phone.
    const timer = setTimeout(() => {
      if (!matchMedia("(max-width: 767.98px)").matches) return;
      const saved = readInstallState();
      const reason = installReason(saved, {
        pathname,
        now: Date.now(),
        installed: false,
        cookiesAnswered,
      });
      if (!reason) return;
      saveInstallState({ shown: [...saved.shown, reason] });
      setOpen(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [cookiesAnswered, open, pathname, way]);

  if (!open || tabBarHiddenOn(pathname)) return null;

  function later() {
    saveInstallState({ snoozedUntil: Date.now() + INSTALL_SNOOZE_DAYS * 86_400_000 });
    setOpen(false);
  }

  return (
    <section className="cookie invite" aria-labelledby="install-title">
      <div className="invite__head">
        {/* oxlint-disable-next-line nextjs/no-img-element -- a 2 KB drawing, nothing to optimise */}
        <img src="/icon.svg" alt="" width={52} height={52} />
        <h2 id="install-title" className="cookie__title">
          {t("install.title")}
        </h2>
      </div>
      {way === "safari" ? <IosSteps /> : <p>{t("install.lead")}</p>}
      <div className="row">
        {way === "prompt" ? (
          <button
            type="button"
            className="btn"
            onClick={() => askBrowserToInstall().finally(() => setOpen(false))}
          >
            {t("install.add")}
          </button>
        ) : null}
        <button type="button" className="btn btn--secondary" onClick={later}>
          {t("install.later")}
        </button>
      </div>
    </section>
  );
}

/** "Инсталирай KUMMIE" in the footer and in Профил; not on Teen and not inside the installed app. */
export function InstallButton({ className }: { className: string }) {
  const t = useT();
  const pathname = usePathname();
  const way = useInstallWay();
  const [open, setOpen] = useState(false);
  if (way === null || way === "app" || /^\/[a-z]{2}\/teen(\/|$)/.test(pathname)) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => (way === "prompt" ? void askBrowserToInstall() : setOpen(true))}
      >
        {t("install.button")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={t("install.button")} className="sheet--small">
        <div className="sheet__head">
          <h2 className="h3">{t("install.button")}</h2>
          <button type="button" className="icon-btn" aria-label={t("close")} onClick={() => setOpen(false)}>
            <CloseIcon />
          </button>
        </div>
        {way === "other" ? <p>{t("install.other")}</p> : <IosSteps />}
      </Sheet>
    </>
  );
}
