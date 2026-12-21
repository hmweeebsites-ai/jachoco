import type { Lang } from "./lang";

export function money(amount: number, lang: Lang): string {
  const n = new Intl.NumberFormat("en-AE", { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
  return lang === "ar" ? `${n} د.إ` : `AED ${n}`;
}

export function dateTime(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dubai",
  }).format(new Date(iso));
}

export function dateOnly(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Dubai" }).format(new Date(iso));
}

/** yyyy-mm-dd for a date in the UAE timezone. */
export function dubaiDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(d);
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "item";
}

/** A name typed in one language is used for both, so the admin never has to fill the second one. Null when both are empty. */
export function fillNames(en: string, ar: string): { name_en: string; name_ar: string } | null {
  const e = en.trim();
  const a = ar.trim();
  if (!e && !a) return null;
  return { name_en: e || a, name_ar: a || e };
}
