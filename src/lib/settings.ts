import wafer from "@/assets/wafer.jpg";
import crunchy from "@/assets/crunchy.jpg";

export type SiteSettings = {
  logo_url: string | null;
  announcement: { active: boolean; en: string; ar: string };
  hero: {
    eyebrow_en: string;
    eyebrow_ar: string;
    title_en: string;
    title_ar: string;
    text_en: string;
    text_ar: string;
    image_url: string | null;
  };
  story: { active: boolean; title_en: string; title_ar: string; text_en: string; text_ar: string; image_url: string | null };
  promo: { active: boolean; title_en: string; title_ar: string; text_en: string; text_ar: string; image_url: string | null };
  contact: { phone: string; whatsapp: string; email: string; instagram: string; tiktok: string };
  /** Bank transfer is the only way to pay. Empty bank details show placeholders until the owner fills them in. */
  payment: { instructions_en: string; instructions_ar: string; bank_details_en: string; bank_details_ar: string };
  invoice: { note_en: string; note_ar: string };
};

export const DEFAULT_SETTINGS: SiteSettings = {
  logo_url: null,
  announcement: { active: false, en: "", ar: "" },
  hero: {
    eyebrow_en: "JA Chocolicious",
    eyebrow_ar: "JA Chocolicious",
    title_en: "From an Emirati home to the world",
    title_ar: "من دار إماراتية إلى العالم",
    text_en: "Every piece is made with care to bring you a sweet moment and a taste worth remembering.",
    text_ar: "من حبنا للشوكليت صنعنا لكم كل قطعة بعناية، نتمنى أن تحمل لكم لحظة حلوة ومذاقًا يستحق أن يُذكر.",
    image_url: wafer,
  },
  story: {
    active: true,
    title_en: "Our story",
    title_ar: "حكايتنا",
    text_en:
      "Our story began in an Emirati home inspired by our love for chocolate. Every piece is made with care to bring you a sweet moment and a taste worth remembering. Thank you for choosing JA Chocolicious.",
    text_ar:
      "من دار إماراتية بدأت حكايتنا، ومن حبنا للشوكليت صنعنا لكم كل قطعة بعناية، نتمنى أن تحمل لكم هذه القطعة لحظة حلوة، ومذاقًا يستحق أن يُذكر. شكرًا لاختياركم JA Chocolicious.",
    image_url: crunchy,
  },
  promo: { active: false, title_en: "", title_ar: "", text_en: "", text_ar: "", image_url: null },
  contact: {
    phone: "",
    whatsapp: "+971564117004",
    email: "",
    instagram: "https://www.instagram.com/ja.chocolicious/",
    tiktok: "https://www.tiktok.com/@ja.chocolicious/",
  },
  payment: {
    instructions_en:
      "Payment is by bank transfer. After placing your order, transfer the order total to the account below and send us the transfer receipt with your order number.",
    instructions_ar: "الدفع عن طريق التحويل البنكي. بعد إرسال طلبكم، حوّلوا إجمالي الطلب إلى الحساب أدناه وأرسلوا لنا إيصال التحويل مع رقم الطلب.",
    bank_details_en: "",
    bank_details_ar: "",
  },
  invoice: { note_en: "Thank you for choosing JA Chocolicious.", note_ar: "شكرًا لاختياركم JA Chocolicious." },
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function merge<T>(base: T, over: unknown): T {
  if (!isRecord(base) || !isRecord(over)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(base)) {
    const b = (base as Record<string, unknown>)[key];
    const o = over[key];
    if (o === undefined) continue;
    if (isRecord(b)) out[key] = merge(b, o);
    else if (b === null) out[key] = typeof o === "string" || o === null ? o : b;
    else if (typeof o === typeof b) out[key] = o;
  }
  return out as T;
}

/**
 * What is saved for the built-in pictures is "none chosen": their address changes when the site is rebuilt,
 * so a stored copy of it would stop working.
 */
export function withoutBuiltInPictures(settings: SiteSettings) {
  const chosen = (url: string | null, builtIn: string | null) => (url === builtIn ? null : url);
  return {
    ...settings,
    hero: { ...settings.hero, image_url: chosen(settings.hero.image_url, DEFAULT_SETTINGS.hero.image_url) },
    story: { ...settings.story, image_url: chosen(settings.story.image_url, DEFAULT_SETTINGS.story.image_url) },
  };
}

/** Fills anything the admin has not set yet with the built-in brand defaults. */
export function resolveSettings(data: unknown): SiteSettings {
  return merge(DEFAULT_SETTINGS, data);
}

export const ESTABLISHED_YEAR = 2022;

const BANK_PLACEHOLDER = {
  en: "Bank name: to be added\nAccount name: to be added\nIBAN: to be added",
  ar: "اسم البنك: يُضاف لاحقًا\nاسم الحساب: يُضاف لاحقًا\nرقم الآيبان (IBAN): يُضاف لاحقًا",
};

/** What a customer reads about paying by bank transfer. Never invents bank details: empty ones give placeholders. */
export function bankTransferText(payment: SiteSettings["payment"], lang: "en" | "ar"): { instructions: string; details: string } {
  const first = (a: string, b: string) => a.trim() || b.trim();
  const instructions = lang === "ar" ? first(payment.instructions_ar, payment.instructions_en) : first(payment.instructions_en, payment.instructions_ar);
  const details = lang === "ar" ? first(payment.bank_details_ar, payment.bank_details_en) : first(payment.bank_details_en, payment.bank_details_ar);
  return { instructions, details: details || BANK_PLACEHOLDER[lang] };
}

/** The chat link for a WhatsApp number, or null when the number is missing or not a phone number. */
export function whatsappLink(number: string): string | null {
  const digits = number.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}

/** Accepts a full https link or a plain username; anything else gives null. */
export function socialLink(value: string, base: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^https:\/\/[^\s<>"']+$/i.test(v)) return v;
  const name = v.replace(/^@/, "");
  return /^[A-Za-z0-9._]{1,60}$/.test(name) ? base + name : null;
}

/** Fills the gaps in saved data with defaults, keeping only values of the expected type. */
export const mergeDefaults = merge;
