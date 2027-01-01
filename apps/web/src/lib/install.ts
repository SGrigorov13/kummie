"use client";

import { EMPTY_INSTALL_STATE, type InstallState } from "@kummie/core";
import { useSyncExternalStore } from "react";

/** localStorage key of the invitation to install (visits, what was shown, "Не сега"). */
const INSTALL_KEY = "kummie-install";

/** Chromium only, not in the DOM types. */
type PromptEvent = Event & { prompt: () => Promise<void> };
declare global {
  interface Window {
    kummieInstall?: PromptEvent | null;
  }
}

export function readInstallState(): InstallState {
  try {
    const raw = localStorage.getItem(INSTALL_KEY);
    return raw
      ? { ...EMPTY_INSTALL_STATE, ...(JSON.parse(raw) as Partial<InstallState>) }
      : EMPTY_INSTALL_STATE;
  } catch {
    return EMPTY_INSTALL_STATE;
  }
}

export function saveInstallState(change: Partial<InstallState>): void {
  try {
    localStorage.setItem(INSTALL_KEY, JSON.stringify({ ...readInstallState(), ...change }));
  } catch {
    // Storage blocked: no invitation is counted.
  }
}

/** One visit = one browser session. */
export function countVisit(): void {
  try {
    if (sessionStorage.getItem(INSTALL_KEY)) return;
    sessionStorage.setItem(INSTALL_KEY, "1");
    saveInstallState({ visits: readInstallState().visits + 1 });
  } catch {
    // Storage blocked.
  }
}

/** "app": opened from the home screen; "prompt": the browser can install; the rest need steps. */
export type InstallWay = "app" | "prompt" | "safari" | "ios" | "other";

function installWay(): InstallWay {
  if (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  )
    return "app";
  if (window.kummieInstall) return "prompt";
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) return /Version\/.+Safari/.test(agent) ? "safari" : "ios";
  return "other";
}

function subscribe(onChange: () => void) {
  window.addEventListener("kummie-install", onChange);
  return () => window.removeEventListener("kummie-install", onChange);
}

/** Null on the server and during hydration. */
export function useInstallWay(): InstallWay | null {
  return useSyncExternalStore(subscribe, installWay, () => null);
}

/** The browser's own dialog; it can be used once per offer. */
export async function askBrowserToInstall(): Promise<void> {
  const offer = window.kummieInstall;
  if (!offer) return;
  try {
    await offer.prompt();
  } catch {
    // Used already, or the browser refused: the button goes back to the written steps.
  }
  window.kummieInstall = null;
  window.dispatchEvent(new Event("kummie-install"));
}
