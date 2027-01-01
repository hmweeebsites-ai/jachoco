import { supabase } from "@/integrations/supabase/client";
import type { OrderView } from "./catalog";
import { resolveSettings, withoutBuiltInPictures, type SiteSettings } from "./settings";
import type { Json } from "@/integrations/supabase/types";

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
export const MEDIA_PREFIX = "/api/public/media/";

/** Saves a picture in the store's image folder and returns the address to show it. */
export async function uploadImage(file: File, folder: string): Promise<string> {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error("TYPE");
  if (file.size > 8 * 1024 * 1024) throw new Error("SIZE");
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) throw error;
  return MEDIA_PREFIX + path;
}

/** Deletes an uploaded picture. Built-in brand pictures are left alone. */
export async function removeImage(url: string | null | undefined) {
  if (!url || !url.startsWith(MEDIA_PREFIX)) return;
  await supabase.storage.from("media").remove([url.slice(MEDIA_PREFIX.length)]);
}

export async function fetchSettings(): Promise<SiteSettings> {
  const { data, error } = await supabase.from("site_settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw error;
  return resolveSettings(data?.data);
}

export async function saveSettings(settings: SiteSettings) {
  const { error } = await supabase.from("site_settings").update({ data: withoutBuiltInPictures(settings) as unknown as NonNullable<Json> }).eq("id", 1);
  if (error) throw error;
}

export type Overview = {
  orders_today: number;
  revenue_today: number;
  revenue_month: number;
  orders_total: number;
  new_orders: number;
  unpaid_orders: number;
  unpaid_amount: number;
  customers: number;
  low_stock: number;
};

export async function fetchOverview(): Promise<Overview> {
  const { data, error } = await supabase.rpc("admin_overview");
  if (error) throw error;
  return data as unknown as Overview;
}

export const ORDER_COLUMNS =
  "id, order_number, invoice_number, public_token, status, payment_method, payment_status, customer_name, customer_phone, customer_email, zone_name_en, zone_name_ar, area, villa_number, location_url, address, notes, admin_notes, subtotal, discount_code, discount_amount, delivery_fee, total, created_at";

export type AdminOrder = OrderView & { id: string; admin_notes: string };

export async function fetchOrder(id: string): Promise<AdminOrder | null> {
  const { data, error } = await supabase
    .from("orders")
    .select(`${ORDER_COLUMNS}, order_items(name_en, name_ar, options_en, options_ar, image_url, unit_price, quantity, line_total, logo_path, custom_note)`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { order_items, ...order } = data;
  return { ...order, items: order_items };
}

/** Removes characters that would break a search filter. */
export function cleanSearch(q: string): string {
  return q.replace(/[,()%*\\"']/g, " ").trim().slice(0, 60);
}

/** A short-lived link to a logo a customer uploaded with a custom tray order. Only the admin can make one. */
export async function customerLogoLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("media").createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error("No link");
  return data.signedUrl;
}
