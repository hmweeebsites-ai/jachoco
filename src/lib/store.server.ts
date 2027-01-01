import type { Json } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { asImages, asOptions, type OrderView, type StoreData } from "./catalog";
import type { CartLine, DiscountProblem, PricedItem } from "./pricing";
import { resolveSettings } from "./settings";
import { OWNER_EMAIL } from "./owner";
import { CHECKOUT_PAYMENT_METHODS, type CheckoutPaymentMethod } from "./checkout-schema";
import { resolveNotificationSettings } from "./notify";
import { onlinePaymentReady, settleOpenPayment, setupFrom, startPayment } from "./ziina.server";
import { retryDecision, type PaymentNow, type PreviousOrder } from "./checkout-retry";
import { hasServiceKey, publicClient, serverAction, serverKey, shopConfig } from "./server-db.server";

export async function loadStoreData(): Promise<StoreData> {
  const sb = publicClient();
  const [config, categories, products, zones] = await Promise.all([
    shopConfig(),
    sb.from("categories").select("id, slug, name_en, name_ar, description_en, description_ar, image_url").eq("is_active", true).order("sort_order").order("id"),
    sb
      .from("products")
      .select("id, category_id, slug, name_en, name_ar, description_en, description_ar, price, compare_at_price, stock, images, options, is_featured, allows_logo, custom_price")
      .eq("is_active", true)
      .order("sort_order")
      .order("id"),
    sb.from("delivery_zones").select("id, name_en, name_ar, fee, free_over").eq("is_active", true).order("sort_order").order("id"),
  ]);
  const failed = categories.error ?? products.error ?? zones.error;
  if (failed) {
    console.error("loadStoreData failed", failed);
    throw new Error("The store could not be loaded");
  }
  return {
    settings: resolveSettings(config.settings),
    categories: categories.data ?? [],
    products: (products.data ?? []).map((p) => ({ ...p, images: asImages(p.images), options: asOptions(p.options) })),
    zones: zones.data ?? [],
    onlinePayment: setupFrom(config).ready,
  };
}

export type CheckoutInput = {
  lines: CartLine[];
  zoneId: string | null;
  code: string | null;
};

type Totals = { subtotal: number; discountAmount: number; discountProblem: DiscountProblem | null; deliveryFee: number; total: number };
type Refusal = { ok: false; error: string; productId?: string };
export type QuoteResult = ({ ok: true } & Totals) | Refusal;

const refusal = (r: Refusal): Refusal => ({ ok: false, error: r.error, ...(r.productId ? { productId: r.productId } : {}) });

/**
 * The database prices the order from the shop's own rows. With a checkout key, what that unpaid order already
 * holds counts as available.
 */
async function priceInDatabase(input: CheckoutInput, checkoutKey?: string): Promise<({ ok: true; items: PricedItem[] } & Totals) | Refusal> {
  const { data, error } = await publicClient().rpc("quote_order", {
    p: { lines: input.lines, zoneId: input.zoneId, code: input.code, checkoutKey: checkoutKey ?? null } as unknown as Json,
  });
  if (error) {
    console.error("quote_order failed", error);
    throw new Error("The order could not be priced");
  }
  return data as unknown as ({ ok: true; items: PricedItem[] } & Totals) | Refusal;
}

export async function quoteOrder(input: CheckoutInput): Promise<QuoteResult> {
  const priced = await priceInDatabase(input);
  if (!priced.ok) return refusal(priced);
  const { subtotal, discountAmount, discountProblem, deliveryFee, total } = priced;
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
  paymentMethod: CheckoutPaymentMethod;
  language: "en" | "ar";
  checkoutKey?: string | undefined;
};
/** payUrl is Ziina's payment page for a card order; without it the customer pays from their order page. */
export type PlaceOrderResult = { ok: true; token: string; orderNumber: string; payUrl: string | null; existing?: "paid" | "processing" } | { ok: false; error: string; productId?: string };

/** The order this browser's checkout key belongs to, if any. */
async function previousOrder(key: string) {
  const { data, error } = await publicClient().rpc("checkout_state", { _key: key });
  if (error) throw error;
  return data as unknown as (PreviousOrder & { id: string; public_token: string; order_number: string }) | null;
}

export async function placeOrder(input: PlaceOrderInput, origin: string | null = null): Promise<PlaceOrderResult> {
  // Card payment needs the Ziina key, so a host without it takes no order.
  if (!(await serverKey())) return { ok: false, error: "ONLINE_UNAVAILABLE" };
  // Every order starts unpaid, and is marked paid only after Ziina confirms it.
  if (!CHECKOUT_PAYMENT_METHODS.includes(input.paymentMethod)) return { ok: false, error: "METHOD_UNAVAILABLE" };
  if (!(await onlinePaymentReady())) return { ok: false, error: "ONLINE_UNAVAILABLE" };

  const previous = input.checkoutKey ? await previousOrder(input.checkoutKey) : null;
  const unpaid = previous?.status === "new" && previous.payment_status === "unpaid" && previous.payment_method === "online";
  const payment: PaymentNow = previous && unpaid ? await settleOpenPayment(previous.public_token) : "none";

  let reuse = false;
  if (previous) {
    const priced = await priceInDatabase(input, input.checkoutKey);
    if (!priced.ok) return refusal(priced);
    const decision = retryDecision(previous, { phone: input.phone, area: input.area, villa: input.villa, items: priced.items }, payment, new Date());
    if (decision === "show") {
      const paid = payment === "paid" || previous.payment_status === "paid";
      return { ok: true, token: previous.public_token, orderNumber: previous.order_number, payUrl: null, existing: paid ? "paid" : "processing" };
    }
    reuse = decision === "reuse";
  }

  // Only what was chosen and typed is sent: the database works out every price itself.
  const { data, error } = await publicClient().rpc("place_order", {
    p: { ...input, email: input.email ?? "", previousOrderId: previous?.id ?? null, reuse } as unknown as Json,
  });
  if (error) {
    console.error("place_order failed", error);
    return { ok: false, error: "FAILED" };
  }
  const result = data as unknown as ({ ok: true; public_token: string; order_number: string }) | Refusal;
  if (!result.ok) return refusal(result);
  // The order is saved; its alerts are sent now. Without the master key the database asks the main site to send them.
  if (hasServiceKey()) {
    try {
      const { dispatchNotifications } = await import("./notify.server");
      await dispatchNotifications(15);
    } catch (e) {
      console.error("order notifications failed", e);
    }
  }
  let payUrl: string | null = null;
  // The order is saved first, waiting for payment. If the payment page cannot be opened now, the customer pays from the order page.
  try {
    const started = await startPayment(result.public_token, origin);
    if (started.ok) payUrl = started.url;
  } catch (e) {
    console.error("startPayment failed", e);
  }
  return { ok: true, token: result.public_token, orderNumber: result.order_number, payUrl };
}

/** The order link holds an unguessable token; knowing it is what lets a customer see their order. */
export async function loadOrderByToken(token: string): Promise<{ order: OrderView; settings: ReturnType<typeof resolveSettings>; pushOffered: boolean } | null> {
  const [found, config] = await Promise.all([publicClient().rpc("get_order", { _token: token }), shopConfig()]);
  if (found.error) {
    console.error("loadOrderByToken failed", found.error);
    throw new Error("The order could not be loaded");
  }
  if (!found.data) return null;
  // Signing a customer's phone up for updates needs the master key.
  const pushOffered = hasServiceKey() && resolveNotificationSettings({ customer: config.customerAlerts }).customer.push.enabled;
  return { order: found.data as unknown as OrderView, settings: resolveSettings(config.settings), pushOffered };
}

export async function ownerExists(): Promise<boolean> {
  // Unknown counts as "exists", so first-time setup is never offered and the owner can still sign in.
  if (!hasServiceKey()) return true;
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

/** Shop pictures are read with the publishable key: the database lets it read those folders and no others. */
export async function downloadMedia(path: string) {
  return publicClient().storage.from("media").download(path);
}

const LOGO_KINDS: { ext: string; type: string; test: (b: Uint8Array) => boolean }[] = [
  { ext: "png", type: "image/png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: "jpg", type: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

export type LogoUploadResult = { ok: true; path: string } | { ok: false; error: "TYPE" | "SIZE" | "FAILED" };

/**
 * Stores a logo image (PNG or JPG) a customer attaches to a Custom Tray order. The file type is decided from the file's own
 * first bytes, never from its name, and the file is kept in a folder only the admin can open.
 */
export async function saveCustomerLogo(file: File, maxBytes: number): Promise<LogoUploadResult> {
  if (file.size === 0 || file.size > maxBytes) return { ok: false, error: "SIZE" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = LOGO_KINDS.find((k) => k.test(bytes));
  if (!kind) return { ok: false, error: "TYPE" };
  if (!(await serverKey())) return { ok: false, error: "FAILED" };
  const path = `customer-logos/${crypto.randomUUID()}.${kind.ext}`;
  // Storage takes this one file name, once, because the server has checked the file.
  try {
    await serverAction("allow_upload", { path });
  } catch (e) {
    console.error("saveCustomerLogo was not approved", e);
    return { ok: false, error: "FAILED" };
  }
  const { error } = await publicClient().storage.from("media").upload(path, bytes, { contentType: kind.type });
  if (error) {
    console.error("saveCustomerLogo failed", error);
    return { ok: false, error: "FAILED" };
  }
  return { ok: true, path };
}
