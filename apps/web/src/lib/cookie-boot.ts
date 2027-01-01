/** Same key as before: old fields (cart, orders, the Kummies preview) are dropped on save. */
export const STORAGE_KEY = "kummie-local-v3";

/** Before the first paint: no cookie banner for those who answered it already. */
export const cookieBootScript = `try{var c=(JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)}))||{}).cookies;if(c&&c!=="unknown")document.documentElement.dataset.cookies="ok"}catch(e){}`;
