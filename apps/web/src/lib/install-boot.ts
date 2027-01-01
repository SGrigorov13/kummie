/**
 * The browser may offer the installation before React starts: kept for our own button, and its
 * built-in banner never appears by itself (Teen included).
 */
export const installBootScript = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.kummieInstall=e;dispatchEvent(new Event("kummie-install"))});addEventListener("appinstalled",function(){window.kummieInstall=null;dispatchEvent(new Event("kummie-install"))});`;
