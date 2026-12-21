import wafer from "@/assets/wafer.jpg.asset.json";
import crunchy from "@/assets/crunchy.jpg.asset.json";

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
  contact: { phone: string; whatsapp: string; email: string; instagram: string };
  payment: { cod: boolean; bank_transfer: boolean; bank_details_en: string; bank_details_ar: string };
  invoice: { note_en: string; note_ar: string };
};

export const DEFAULT_SETTINGS: SiteSettings = {
  logo_url: null,
  announcement: { active: false, en: "", ar: "" },
  hero: {
    eyebrow_en: "AJ Chocolicious",
    eyebrow_ar: "AJ Chocolicious",
    title_en: "From an Emirati home to the world",
    title_ar: "من دار إماراتية إلى العالم",
    text_en: "Every piece is made with care to bring you a sweet moment and a taste worth remembering.",
    text_ar: "من حبنا للشوكليت صنعنا لكم كل قطعة بعناية، نتمنى أن تحمل لكم لحظة حلوة ومذاقًا يستحق أن يُذكر.",
    image_url: wafer.url,
  },
  story: {
    active: true,
    title_en: "Our story",
    title_ar: "حكايتنا",
    text_en:
      "Our story began in an Emirati home inspired by our love for chocolate. Every piece is made with care to bring you a sweet moment and a taste worth remembering. Thank you for choosing AJ Chocolicious.",
    text_ar:
      "من دار إماراتية بدأت حكايتنا، ومن حبنا للشوكليت صنعنا لكم كل قطعة بعناية، نتمنى أن تحمل لكم هذه القطعة لحظة حلوة، ومذاقًا يستحق أن يُذكر. شكرًا لاختياركم AJ Chocolicious.",
    image_url: crunchy.url,
  },
  promo: { active: false, title_en: "", title_ar: "", text_en: "", text_ar: "", image_url: null },
  contact: { phone: "", whatsapp: "", email: "", instagram: "" },
  payment: { cod: false, bank_transfer: false, bank_details_en: "", bank_details_ar: "" },
  invoice: { note_en: "Thank you for choosing AJ Chocolicious.", note_ar: "شكرًا لاختياركم AJ Chocolicious." },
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

/** Fills anything the admin has not set yet with the built-in brand defaults. */
export function resolveSettings(data: unknown): SiteSettings {
  return merge(DEFAULT_SETTINGS, data);
}
