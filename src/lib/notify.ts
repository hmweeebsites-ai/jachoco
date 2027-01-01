import type { Lang } from "./lang";
import { STATUS_LABEL, bi } from "./labels";
import { money } from "./format";
import { mergeDefaults } from "./settings";

export const ADMIN_EVENTS = ["new_order", "paid", "status_change", "cancelled", "low_stock", "out_of_stock"] as const;
export type AdminEvent = (typeof ADMIN_EVENTS)[number];
export const ADMIN_CHANNELS = ["in_app", "push", "email"] as const;
export type AdminChannel = (typeof ADMIN_CHANNELS)[number];
export const CUSTOMER_EVENTS = ["placed", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"] as const;
export type CustomerEvent = (typeof CUSTOMER_EVENTS)[number];

type ChannelPrefs = { enabled: boolean; events: Record<AdminEvent, boolean> };
export type NotificationSettings = {
  admin: Record<AdminChannel, ChannelPrefs>;
  customer: { push: { enabled: boolean }; email: { enabled: boolean }; whatsapp: { enabled: boolean }; events: Record<CustomerEvent, boolean> };
  sound: { enabled: boolean; volume: number };
  /** Language of the emails sent to the admin. */
  language: string;
  /** Where the shop's alert emails go, set by the owner. Empty means no alert emails. Never a customer's address. */
  email_to: string;
};

const allOn: Record<AdminEvent, boolean> = { new_order: true, paid: true, status_change: true, cancelled: true, low_stock: true, out_of_stock: true };

/** Used for anything the saved settings do not have yet. */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  admin: {
    in_app: { enabled: true, events: { ...allOn } },
    push: { enabled: true, events: { ...allOn, status_change: false } },
    email: { enabled: true, events: { ...allOn, status_change: false } },
  },
  customer: {
    push: { enabled: true },
    email: { enabled: false },
    whatsapp: { enabled: false },
    events: { placed: true, confirmed: true, preparing: true, out_for_delivery: true, delivered: true, cancelled: true },
  },
  sound: { enabled: true, volume: 0.7 },
  language: "en",
  email_to: "ja.chocolicious@icloud.com",
};

export function resolveNotificationSettings(data: unknown): NotificationSettings {
  const s = mergeDefaults(DEFAULT_NOTIFICATION_SETTINGS, data);
  return { ...s, language: s.language === "ar" ? "ar" : "en", sound: { ...s.sound, volume: Math.min(1, Math.max(0, s.sound.volume)) } };
}

/** The one address alert emails may be sent to, or null when the value is empty or not a single email address. */
export function adminEmailRecipient(value: string): string | null {
  const v = value.trim();
  return v.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v) ? v : null;
}

/** Email to the shop's own address needs the shop's email domain, which is not set up yet. */
export const ADMIN_EMAIL_READY = false;

/** Customer email needs a sender domain and WhatsApp needs a connected WhatsApp Business account; neither is set up yet. */
export const CUSTOMER_EMAIL_READY = false;
export const WHATSAPP_READY = false;

export type NotificationData = {
  order_number?: string;
  customer_name?: string;
  total?: number;
  status?: string;
  old_status?: string;
  token?: string;
  name_en?: string;
  name_ar?: string;
  stock?: number;
};

export type NotificationText = { title: string; body: string };

function statusName(status: string | undefined, lang: Lang): string {
  return bi(STATUS_LABEL, status ?? "")[lang];
}

/** What the admin reads for one event, in the dashboard, a push alert or an email. */
export function adminText(kind: string, d: NotificationData, lang: Lang): NotificationText {
  const ar = lang === "ar";
  const no = d.order_number ?? "";
  const who = [d.customer_name, typeof d.total === "number" ? money(d.total, lang) : ""].filter(Boolean).join(" · ");
  const product = (ar ? d.name_ar : d.name_en) || d.name_en || d.name_ar || "";
  switch (kind) {
    case "new_order":
      return { title: ar ? `طلب جديد ${no}` : `New order ${no}`, body: who };
    case "paid":
      return { title: ar ? `تم استلام الدفع للطلب ${no}` : `Payment received for order ${no}`, body: who };
    case "cancelled":
      return { title: ar ? `تم إلغاء الطلب ${no}` : `Order ${no} cancelled`, body: who };
    case "status_change":
      return { title: ar ? `الطلب ${no}: ${statusName(d.status, lang)}` : `Order ${no}: ${statusName(d.status, lang)}`, body: who };
    case "low_stock":
      return { title: ar ? `مخزون منخفض: ${product}` : `Low stock: ${product}`, body: ar ? `بقي ${d.stock ?? 0} فقط` : `Only ${d.stock ?? 0} left` };
    case "out_of_stock":
      return { title: ar ? `نفد المخزون: ${product}` : `Out of stock: ${product}`, body: ar ? "لا يمكن للعملاء طلبه حتى تضيف مخزونًا." : "Customers cannot order it until you add stock." };
    default:
      return { title: ar ? "إشعار تجريبي" : "Test notification", body: ar ? "الإشعارات تعمل." : "Notifications are working." };
  }
}

/** The phone alert. It can show on a locked screen, so it names the order and total but never the customer. */
export function adminPushText(kind: string, d: NotificationData, lang: Lang): NotificationText {
  const ar = lang === "ar";
  const title = "JA Chocolicious";
  const text = adminText(kind, d, lang);
  if (kind === "low_stock" || kind === "out_of_stock" || kind === "test") return { title, body: `${text.title}\n${text.body}` };
  const headline = kind === "new_order" ? (ar ? "طلب جديد!" : "New Order!") : text.title;
  const detail = [d.order_number, typeof d.total === "number" ? money(d.total, lang) : ""].filter(Boolean).join(" · ");
  return { title, body: [headline, detail, ar ? "اضغط لعرض الطلب." : "Tap to view the order."].filter(Boolean).join("\n") };
}

/** The dashboard page a tapped alert opens. */
export function adminAlertPath(orderId: string | null): string {
  return orderId ? `/admin/orders/${orderId}` : "/admin/products";
}

/** Alerts about the shop go only to a device registered by someone who is still an admin. */
export function isOwnerDevice(device: { audience: string; user_id: string | null }, adminIds: ReadonlySet<string>): boolean {
  return device.audience === "admin" && device.user_id !== null && adminIds.has(device.user_id);
}

/** Where to go after signing in: the order whose alert was tapped, otherwise the dashboard home. */
export function orderIdFromPath(path: string | null): string | null {
  return /^\/admin\/orders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(path ?? "")?.[1] ?? null;
}

/** What a customer reads about their own order. */
export function customerText(kind: string, d: NotificationData, lang: Lang): NotificationText {
  const ar = lang === "ar";
  const title = ar ? `JA Chocolicious — الطلب ${d.order_number ?? ""}` : `JA Chocolicious — order ${d.order_number ?? ""}`;
  const key = kind === "new_order" ? "placed" : kind === "cancelled" ? "cancelled" : (d.status ?? "");
  const lines: Record<string, [string, string]> = {
    placed: ["We have received your order. Thank you!", "استلمنا طلبكم. شكرًا لكم!"],
    new: ["We have received your order.", "استلمنا طلبكم."],
    confirmed: ["Your order is confirmed.", "تم تأكيد طلبكم."],
    preparing: ["We are preparing your order.", "طلبكم قيد التحضير."],
    out_for_delivery: ["Your order is on its way to you.", "طلبكم في الطريق إليكم."],
    delivered: ["Your order has been delivered. Enjoy!", "تم توصيل طلبكم. بالهناء والشفاء!"],
    cancelled: ["Your order has been cancelled.", "تم إلغاء طلبكم."],
  };
  const line = lines[key] ?? [`Order status: ${statusName(d.status, "en")}`, `حالة الطلب: ${statusName(d.status, "ar")}`];
  return { title, body: ar ? line[1] : line[0] };
}

const RETRY_MINUTES = [1, 5, 30, 120, 360];

/** Minutes to wait before trying a failed delivery again, or null when it has been tried enough and is given up. */
export function retryDelayMinutes(attemptsMade: number): number | null {
  return RETRY_MINUTES[attemptsMade - 1] ?? null;
}

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];

/** Only the browsers' own push services are accepted, so the server never calls an address a visitor made up. */
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}
