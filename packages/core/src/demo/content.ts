import type { CalendarEntry } from "../types";

/** @demo Sample comeback calendar. Dates are not an official schedule. */
export const calendar: readonly CalendarEntry[] = [
  {
    id: "cal-1",
    groupId: "stray-kids",
    when: "2026-12-04",
    title: { bg: "Примерен предзаказ", en: "Sample pre-order" },
    kind: { bg: "Демо дата, не е официален график", en: "Demo date, not an official schedule" },
  },
  {
    id: "cal-2",
    groupId: "ive",
    when: "2026-12-18",
    title: { bg: "Примерно издание", en: "Sample release" },
    kind: { bg: "Демо дата, не е официален график", en: "Demo date, not an official schedule" },
  },
  {
    id: "cal-3",
    groupId: "enhypen",
    when: "2027-01-09",
    title: { bg: "Примерен клип", en: "Sample video" },
    kind: { bg: "Демо дата, не е официален график", en: "Demo date, not an official schedule" },
  },
];
