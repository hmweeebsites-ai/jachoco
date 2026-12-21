import type { Tables } from "@/integrations/supabase/types";
import type { OptionGroup } from "./pricing";
import type { SiteSettings } from "./settings";

export type StoreCategory = Pick<Tables<"categories">, "id" | "slug" | "name_en" | "name_ar" | "description_en" | "description_ar" | "image_url">;
export type StoreProduct = {
  id: string;
  category_id: string | null;
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  price: number;
  compare_at_price: number | null;
  stock: number;
  images: string[];
  options: OptionGroup[];
  is_featured: boolean;
  allows_logo: boolean;
  custom_price: number | null;
};
export type StoreZone = { id: string; name_en: string; name_ar: string; fee: number; free_over: number | null };
export type StoreData = { settings: SiteSettings; categories: StoreCategory[]; products: StoreProduct[]; zones: StoreZone[]; onlinePayment: boolean };

export function asImages(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
}

export function asOptions(value: unknown): OptionGroup[] {
  if (!Array.isArray(value)) return [];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return value
    .filter((g): g is Record<string, unknown> => typeof g === "object" && g !== null)
    .map((g) => ({
      name_en: str(g["name_en"]),
      name_ar: str(g["name_ar"]),
      choices: (Array.isArray(g["choices"]) ? g["choices"] : [])
        .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null)
        .map((c) => ({ label_en: str(c["label_en"]), label_ar: str(c["label_ar"]), price_delta: Number(c["price_delta"]) || 0 })),
    }))
    .filter((g) => g.choices.length > 0);
}

export type OrderView = {
  order_number: string;
  invoice_number: string;
  public_token: string;
  status: string;
  payment_method: string;
  payment_status: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  zone_name_en: string;
  zone_name_ar: string;
  area: string;
  villa_number: string;
  location_url: string;
  address: string;
  notes: string;
  subtotal: number;
  discount_code: string | null;
  discount_amount: number;
  delivery_fee: number;
  total: number;
  created_at: string;
  items: {
    name_en: string;
    name_ar: string;
    options_en: string;
    options_ar: string;
    image_url: string | null;
    unit_price: number;
    quantity: number;
    line_total: number;
    logo_path: string | null;
    custom_note: string;
  }[];
};
