"use client";

import { offlineKind } from "@kummie/core";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useDemoStore } from "@/lib/demo-store";

/**
 * Starts /sw.js (pages without a connection, D-121) after the cookie choice, and tells it which
 * public page was opened with a link inside the site.
 */
export function ServiceWorker() {
  const pathname = usePathname();
  const { state } = useDemoStore();
  const ready = state.cookies !== "unknown";
  const first = useRef(true);

  useEffect(() => {
    if (!ready || process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const loadedThroughWorker = first.current && navigator.serviceWorker.controller !== null;
    if (first.current) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    first.current = false;
    if (loadedThroughWorker || offlineKind(pathname, window.location.search) !== "page") return;
    navigator.serviceWorker.ready.then(
      (registration) => registration.active?.postMessage({ opened: pathname }),
      () => undefined,
    );
  }, [pathname, ready]);

  return null;
}
