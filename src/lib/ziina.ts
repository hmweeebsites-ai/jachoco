/** Ziina card payments: the parts that are safe to share between the shop pages and the server. */

export const PRODUCTION_URL = "https://jachocolicious.com";
/** The owner's copy hosted on Cloudflare. */
const CLOUDFLARE_HOST = "jachoco.hm-weeebsites.workers.dev";
/** Ziina's smallest payment is 2 AED. */
export const ZIINA_MIN_MINOR = 200;

export const ZIINA_STATUSES = ["requires_payment_instrument", "requires_user_action", "pending", "completed", "failed", "canceled"] as const;
export type ZiinaStatus = (typeof ZIINA_STATUSES)[number];

/** What the customer's order page shows about a card payment. */
export type PayState = "none" | "awaiting" | "processing" | "paid" | "failed" | "cancelled" | "review";
export type PaymentView = { state: PayState; available: boolean };

export type StartPaymentResult = { ok: true; url: string } | { ok: false; error: "NOT_PAYABLE" | "UNAVAILABLE" | "PROCESSING" | "PAID" | "BUSY" | "FAILED" | "SHOP_ACCOUNT" };

/**
 * Ziina refused because of the shop's own account (its wallet cannot receive money, or the access key is not accepted).
 * Pressing "Try again" cannot fix these: the shop owner has to.
 */
export function isShopAccountProblem(reason: string | null | undefined): boolean {
  return reason === "RECIPIENT_NOT_ACTIVE_WALLET" || reason === "AUTH";
}

/** Ziina's own error code from a refused request, or null when the answer carries none. */
export function ziinaErrorCode(body: string): string | null {
  try {
    const code = (JSON.parse(body) as { code?: unknown } | null)?.code;
    return typeof code === "string" && /^[A-Z0-9_]{1,60}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** AED to fils, the unit Ziina charges in: 118 AED is 11800. Refuses anything that is not a whole number of fils. */
export function toMinorUnits(aed: number): number {
  const minor = Math.round(aed * 100);
  if (!Number.isFinite(aed) || aed <= 0 || Math.abs(aed * 100 - minor) > 1e-6) throw new Error("Invalid amount");
  return minor;
}

/** Only "completed" ever means paid. Anything Ziina has not finished stays pending. */
export function paymentStatusFromZiina(status: ZiinaStatus): "pending" | "paid" | "failed" | "cancelled" {
  if (status === "completed") return "paid";
  if (status === "failed") return "failed";
  if (status === "canceled") return "cancelled";
  return "pending";
}

/** The customer can still open Ziina's payment page for this payment. */
export function canContinue(status: string | null): boolean {
  return status === "requires_payment_instrument" || status === "requires_user_action";
}

/** Where Ziina sends the customer back to: the site they ordered on when it is ours, otherwise the live site. */
export function returnBase(origin: string | null | undefined): string {
  if (!origin) return PRODUCTION_URL;
  try {
    const url = new URL(origin);
    const ours = url.hostname === CLOUDFLARE_HOST || url.hostname === "jachocolicious.com" || url.hostname === "www.jachocolicious.com" || url.hostname.endsWith(".lovable.app");
    return url.protocol === "https:" && !url.port && !url.username && ours ? url.origin : PRODUCTION_URL;
  } catch {
    return PRODUCTION_URL;
  }
}

export function returnUrls(base: string, token: string) {
  const page = `${base}/order/${token}`;
  return { success_url: `${page}?pay=success`, cancel_url: `${page}?pay=cancelled`, failure_url: `${page}?pay=failed` };
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Ziina signs each message with HMAC-SHA256 of the exact body, sent as hex in X-Hmac-Signature. */
export async function verifyZiinaSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const given = signature.trim().toLowerCase();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
