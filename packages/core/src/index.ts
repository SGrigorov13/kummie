export * from "./types";
export * from "./vat";
export * from "./money";
export * from "./kummies";
export * from "./kummies-ledger";
export * from "./cart";
export * from "./badges";
export * from "./orders";
export * from "./taxonomy";
export * from "./groups";
export * from "./compliance";
export * from "./age";
export * from "./documents";
export * from "./invoice";
export * from "./golive";
export * from "./batches";
export * from "./shortages";
export * from "./complaints";
export * from "./returns";
export * from "./delivery";
export * from "./ratings";
export * from "./split";
export * from "./margin";
export * from "./referrals";
export * from "./exchange";
export * from "./club-drop";
export * from "./tombola";
export * from "./promo";
export * from "./promo-bar";
export * from "./article";
export * from "./comeback";
export * from "./interactive";
export * from "./home";
export * from "./pwa";

// Demo data stays importable from the root to keep the prototype's public API; prefer
// `@kummie/core/demo` in new code so demo usage is easy to find and remove in M1.
export { askKummie, calendar, demoCategoryOf, productById, products } from "./demo/index";
export type { AssistantReply, DemoCategory } from "./demo/index";
