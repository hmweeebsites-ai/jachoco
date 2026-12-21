import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { asImages, asOptions, type OrderView, type StoreData } from "./catalog";
import { computeOrderTotals, type CartLine, type DiscountProblem, type PricingDiscount } from "./pricing";
import { resolveSettings } from "./settings";
import { OWNER_EMAIL } from "./owner";

/** Reads only what visitors are allowed to see (active products, categories, zones, settings). */
function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export async function loadStoreData(): Promise<StoreData> {
  const sb = publicClient();
  const [settings, categories, products, zones] = await Promise.all([
    // Settings are admin-only in the database; the server reads them for visitors.
    supabaseAdmin.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    sb.from("categories").select("id, slug, name_en, name_ar, description_en, description_ar, image_url").eq("is_active", true).order("sort_order").order("id"),
    sb
      .from("products")
      .select("id, category_id, slug, name_en, name_ar, description_en, description_ar, price, compare_at_price, stock, images, options, is_featured, allows_logo")
      .eq("is_active", true)
      .order("sort_order")
      .order("id"),
    sb.from("delivery_zones").select("id, name_en, name_ar, fee, free_over").eq("is_active", true).order("sort_order").order("id"),
  ]);
  const failed = settings.error ?? categories.error ?? products.error ?? zones.error;
  if (failed) {
    console.error("loadStoreData failed", failed);
    throw new Error("The store could not be loaded");
  }
  return {
    settings: resolveSettings(settings.data?.data),
    categories: categories.data ?? [],
    products: (products.data ?? []).map((p) => ({ ...p, images: asImages(p.images), options: asOptions(p.options) })),
    zones: zones.data ?? [],
  };
}

export type CheckoutInput = {
  lines: CartLine[];
  zoneId: string | null;
  code: string | null;
};

async function priceOrder(input: CheckoutInput) {
  const ids = [...new Set(input.lines.map((l) => l.productId))];
  const [products, zones, discount] = await Promise.all([
    supabaseAdmin.from("products").select("id, name_en, name_ar, price, stock, is_active, options, images, allows_logo").in("id", ids),
    supabaseAdmin.from("delivery_zones").select("id, name_en, name_ar, fee, free_over").eq("is_active", true),
    input.code
      ? supabaseAdmin.from("discounts").select("*").eq("code", input.code.trim().toUpperCase()).maybeSingle()
      : Promise.resolve({ data: undefined, error: null }),
  ]);
  if (products.error || zones.error || discount.error) {
    console.error("priceOrder failed", products.error ?? zones.error ?? discount.error);
    throw new Error("The order could not be priced");
  }
  const activeZones = zones.data ?? [];
  const zone = activeZones.find((z) => z.id === input.zoneId) ?? null;
  const totals = computeOrderTotals({
    lines: input.lines,
    products: (products.data ?? []).map((p) => ({ ...p, options: asOptions(p.options), images: asImages(p.images) })),
    zone,
    ...(input.code ? { discount: (discount.data ?? null) as PricingDiscount | null } : {}),
    now: new Date(),
  });
  return { totals, zone, zoneRequired: activeZones.length > 0, discountId: (discount.data as PricingDiscount | null | undefined)?.id ?? null };
}

export type QuoteResult =
  | { ok: true; subtotal: number; discountAmount: number; discountProblem: DiscountProblem | null; deliveryFee: number; total: number }
  | { ok: false; error: string; productId?: string };

export async function quoteOrder(input: CheckoutInput): Promise<QuoteResult> {
  const { totals } = await priceOrder(input);
  if (!totals.ok) return { ok: false, error: totals.error, ...(totals.productId ? { productId: totals.productId } : {}) };
  const { subtotal, discountAmount, discountProblem, deliveryFee, total } = totals;
  return { ok: true, subtotal, discountAmount, discountProblem, deliveryFee, total };
}

export type PlaceOrderInput = CheckoutInput & {
  name: string;
  phone: string;
  email: string | null;
  area: string;
  villa: string;
  locationUrl: string;
  address: string;
  notes: string;
  paymentMethod: "pending" | "cod" | "bank_transfer";
  language: "en" | "ar";
};
export type PlaceOrderResult = { ok: true; token: string; orderNumber: string } | { ok: false; error: string; productId?: string };

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const { totals, zone, zoneRequired, discountId } = await priceOrder(input);
  if (!totals.ok) return { ok: false, error: totals.error, ...(totals.productId ? { productId: totals.productId } : {}) };
  if (zoneRequired && !zone) return { ok: false, error: "ZONE_REQUIRED" };
  if (totals.discountProblem) return { ok: false, error: "DISCOUNT_INVALID" };

  // Only the payment choices the admin switched on are accepted; otherwise payment is arranged later.
  const settingsRow = await supabaseAdmin.from("site_settings").select("data").eq("id", 1).maybeSingle();
  const pay = resolveSettings(settingsRow.data?.data).payment;
  const allowed = input.paymentMethod === "pending" || (input.paymentMethod === "cod" && pay.cod) || (input.paymentMethod === "bank_transfer" && pay.bank_transfer);
  if (!allowed) return { ok: false, error: "PAYMENT_METHOD" };

  const payload = {
    customer_name: input.name,
    customer_phone: input.phone,
    customer_email: input.email ?? "",
    zone_id: zone?.id ?? "",
    zone_name_en: zone?.name_en ?? "",
    zone_name_ar: zone?.name_ar ?? "",
    area: input.area,
    villa_number: input.villa,
    location_url: input.locationUrl,
    address: input.address,
    notes: input.notes,
    payment_method: input.paymentMethod,
    language: input.language,
    subtotal: totals.subtotal,
    discount_code: totals.discountAmount > 0 && input.code ? input.code.trim().toUpperCase() : "",
    discount_id: totals.discountAmount > 0 && discountId ? discountId : "",
    discount_amount: totals.discountAmount,
    delivery_fee: totals.deliveryFee,
    total: totals.total,
    items: totals.items,
  };
  const { data, error } = await supabaseAdmin.rpc("create_order", { p: payload as unknown as Json });
  if (error) {
    const stock = /OUT_OF_STOCK:([0-9a-f-]+)/.exec(error.message);
    if (stock?.[1]) return { ok: false, error: "OUT_OF_STOCK", productId: stock[1] };
    if (error.message.includes("DISCOUNT_UNAVAILABLE")) return { ok: false, error: "DISCOUNT_INVALID" };
    console.error("create_order failed", error);
    return { ok: false, error: "FAILED" };
  }
  const result = data as { public_token: string; order_number: string };
  return { ok: true, token: result.public_token, orderNumber: result.order_number };
}

/** The order link holds an unguessable token; knowing it is what lets a customer see their order. */
export async function loadOrderByToken(token: string): Promise<{ order: OrderView; settings: ReturnType<typeof resolveSettings> } | null> {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select(
      "order_number, invoice_number, public_token, status, payment_method, payment_status, customer_name, customer_phone, customer_email, zone_name_en, zone_name_ar, area, villa_number, location_url, address, notes, subtotal, discount_code, discount_amount, delivery_fee, total, created_at, order_items(name_en, name_ar, options_en, options_ar, image_url, unit_price, quantity, line_total, logo_path, custom_note)",
    )
    .eq("public_token", token)
    .maybeSingle();
  if (error) {
    console.error("loadOrderByToken failed", error);
    throw new Error("The order could not be loaded");
  }
  if (!data) return null;
  const { order_items, ...order } = data;
  const settingsRow = await supabaseAdmin.from("site_settings").select("data").eq("id", 1).maybeSingle();
  return { order: { ...order, items: order_items }, settings: resolveSettings(settingsRow.data?.data) };
}

export async function ownerExists(): Promise<boolean> {
  const { count, error } = await supabaseAdmin.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "admin");
  if (error) {
    console.error("ownerExists failed", error);
    throw new Error("Could not check the admin account");
  }
  return (count ?? 0) > 0;
}

/** Creates the one admin account, and only while no admin exists yet. */
export async function createOwner(password: string): Promise<{ ok: true } | { ok: false; error: "EXISTS" | "FAILED" }> {
  if (await ownerExists()) return { ok: false, error: "EXISTS" };
  let userId: string | undefined;
  const created = await supabaseAdmin.auth.admin.createUser({ email: OWNER_EMAIL, password, email_confirm: true });
  if (created.data.user) {
    userId = created.data.user.id;
  } else {
    // The account was created earlier but never became admin: reuse it with the new password.
    const list = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
    const existing = list.data?.users.find((u) => u.email === OWNER_EMAIL);
    if (!existing) {
      console.error("createOwner failed", created.error);
      return { ok: false, error: "FAILED" };
    }
    const updated = await supabaseAdmin.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
    if (updated.error) {
      console.error("createOwner update failed", updated.error);
      return { ok: false, error: "FAILED" };
    }
    userId = existing.id;
  }
  const role = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "admin" });
  if (role.error) {
    console.error("createOwner role failed", role.error);
    return { ok: false, error: "FAILED" };
  }
  return { ok: true };
}

export async function downloadMedia(path: string) {
  return supabaseAdmin.storage.from("media").download(path);
}

const LOGO_KINDS: { ext: string; type: string; test: (b: Uint8Array) => boolean }[] = [
  { ext: "png", type: "image/png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: "jpg", type: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "webp", type: "image/webp", test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
  { ext: "pdf", type: "application/pdf", test: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
];

export type LogoUploadResult = { ok: true; path: string } | { ok: false; error: "TYPE" | "SIZE" | "FAILED" };

/**
 * Stores a logo a customer attaches to a custom tray. The file type is decided from the file's own
 * first bytes, never from its name, and the file is kept in a folder only the admin can open.
 */
export async function saveCustomerLogo(file: File, maxBytes: number): Promise<LogoUploadResult> {
  if (file.size === 0 || file.size > maxBytes) return { ok: false, error: "SIZE" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = LOGO_KINDS.find((k) => k.test(bytes));
  if (!kind) return { ok: false, error: "TYPE" };
  const path = `customer-logos/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await supabaseAdmin.storage.from("media").upload(path, bytes, { contentType: kind.type });
  if (error) {
    console.error("saveCustomerLogo failed", error);
    return { ok: false, error: "FAILED" };
  }
  return { ok: true, path };
}
