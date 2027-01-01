import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  PRODUCTION_URL, ZIINA_MIN_MINOR, ZIINA_STATUSES, canContinue, isShopAccountProblem, returnBase, returnUrls, sha256Hex, toMinorUnits, verifyZiinaSignature, ziinaErrorCode,
  type PayState, type PaymentView, type StartPaymentResult,
} from "./ziina";
import type { PaymentNow } from "./checkout-retry";

// Ziina's official API: https://docs.ziina.com/api-reference
const API = "https://api-v2.ziina.com/api";
export const WEBHOOK_URL = `${PRODUCTION_URL}/api/public/ziina/webhook`;

const intentSchema = z.object({
  id: z.string().min(1).max(200),
  amount: z.number(),
  currency_code: z.string(),
  status: z.enum(ZIINA_STATUSES),
  operation_id: z.string().nullish(),
  redirect_url: z.string().nullish(),
  fee_amount: z.number().nullish(),
  tip_amount: z.number().nullish(),
  latest_error: z.object({ message: z.string().nullish(), code: z.string().nullish() }).nullish(),
  card_details: z.object({ card_last_four: z.string().nullish(), card_brand: z.string().nullish() }).nullish(),
});
type Intent = z.infer<typeof intentSchema>;

class ZiinaError extends Error {
  constructor(readonly code: "NOT_CONFIGURED" | "AUTH" | "TIMEOUT" | "API" | "RESPONSE", readonly providerCode: string | null = null) {
    super(code);
  }
}

/** Every call to Ziina goes through here: server only, real account, with a time limit. The key is never logged. */
async function ziina(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const key = process.env["ZIINA_API_KEY"];
  if (!key) throw new ZiinaError("NOT_CONFIGURED");
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error(`Ziina ${method} ${path} did not answer`, e instanceof Error ? e.name : "error");
    throw new ZiinaError("TIMEOUT");
  }
  const text = await response.text();
  if (!response.ok) {
    console.error(`Ziina ${method} ${path} failed [${response.status}]: ${text.slice(0, 500)}`);
    throw new ZiinaError(response.status === 401 || response.status === 403 ? "AUTH" : "API", ziinaErrorCode(text));
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ZiinaError("RESPONSE");
  }
}

async function fetchIntent(id: string): Promise<Intent> {
  const parsed = intentSchema.safeParse(await ziina("GET", `/payment_intent/${encodeURIComponent(id)}`));
  if (!parsed.success || parsed.data.id !== id) throw new ZiinaError("RESPONSE");
  return parsed.data;
}

export type PaymentSetup = { hasKey: boolean; hasSecret: boolean; webhookAt: string | null; webhookUrl: string; enabled: boolean; ready: boolean };

/** Card payment is offered only when everything a real payment needs is in place. */
export async function paymentSetup(): Promise<PaymentSetup> {
  const { data, error } = await supabaseAdmin.from("payment_settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw error;
  const s = (typeof data?.data === "object" && data.data !== null && !Array.isArray(data.data) ? data.data : {}) as Record<string, unknown>;
  const hasKey = Boolean(process.env["ZIINA_API_KEY"]);
  const hasSecret = Boolean(process.env["ZIINA_WEBHOOK_SECRET"]);
  const webhookAt = typeof s["webhook_registered_at"] === "string" && s["webhook_url"] === WEBHOOK_URL ? s["webhook_registered_at"] : null;
  const enabled = s["online_enabled"] !== false;
  return { hasKey, hasSecret, webhookAt, webhookUrl: WEBHOOK_URL, enabled, ready: hasKey && hasSecret && webhookAt !== null && enabled };
}

export async function onlinePaymentReady(): Promise<boolean> {
  try {
    return (await paymentSetup()).ready;
  } catch (e) {
    console.error("paymentSetup failed", e);
    return false;
  }
}

async function saveSetting(patch: Record<string, Json>) {
  const { data } = await supabaseAdmin.from("payment_settings").select("data").eq("id", 1).maybeSingle();
  const current = typeof data?.data === "object" && data.data !== null && !Array.isArray(data.data) ? data.data : {};
  const { error } = await supabaseAdmin.from("payment_settings").update({ data: { ...current, ...patch } }).eq("id", 1);
  if (error) throw error;
}

export type ConnectResult = { ok: true; setup: PaymentSetup } | { ok: false; error: "NO_KEY" | "NO_SECRET" | "AUTH" | "FAILED" };

/**
 * Tells Ziina where to send payment confirmations. Ziina keeps one address per account, so this replaces
 * any address set before, and Ziina offers no way to read the current one first.
 */
export async function connectWebhook(): Promise<ConnectResult> {
  const secret = process.env["ZIINA_WEBHOOK_SECRET"];
  if (!process.env["ZIINA_API_KEY"]) return { ok: false, error: "NO_KEY" };
  if (!secret) return { ok: false, error: "NO_SECRET" };
  try {
    const result = z.object({ success: z.boolean(), error: z.string().nullish() }).safeParse(await ziina("POST", "/webhook", { url: WEBHOOK_URL, secret }));
    if (!result.success || !result.data.success) {
      console.error("Ziina refused the webhook", result.success ? result.data.error : "unexpected answer");
      return { ok: false, error: "FAILED" };
    }
  } catch (e) {
    return { ok: false, error: e instanceof ZiinaError && e.code === "AUTH" ? "AUTH" : "FAILED" };
  }
  await saveSetting({ webhook_url: WEBHOOK_URL, webhook_registered_at: new Date().toISOString() });
  return { ok: true, setup: await paymentSetup() };
}

/** Records what Ziina says about a payment. Only the database step can mark the order paid, after checking amount and currency. */
async function applyIntent(intent: Intent): Promise<string> {
  const details = {
    fee_amount: intent.fee_amount ?? null,
    tip_amount: intent.tip_amount ?? null,
    card_brand: intent.card_details?.card_brand ?? null,
    card_last_four: intent.card_details?.card_last_four ?? null,
    error: intent.latest_error?.message ?? null,
    error_code: intent.latest_error?.code ?? null,
  };
  const { data, error } = await supabaseAdmin.rpc("apply_payment_result", {
    _intent_id: intent.id, _provider_status: intent.status, _amount: Math.round(intent.amount), _currency: intent.currency_code, _details: details,
  });
  if (error) throw error;
  if (data === "review") console.error(`Ziina payment ${intent.id} is completed but does not match its order; it needs checking`);
  if (data === "paid") {
    try {
      const { dispatchNotifications } = await import("./notify.server");
      await dispatchNotifications(10);
    } catch (e) {
      console.error("payment notifications failed", e);
    }
  }
  return data;
}

const PAYMENT_COLUMNS = "id, intent_id, status, provider_status, redirect_url, created_at";

async function payableOrder(token: string) {
  const { data, error } = await supabaseAdmin.from("orders").select("id, order_number, total, status, payment_method, payment_status").eq("public_token", token).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Starts (or continues) the card payment for an order. An order has one open payment at a time: while Ziina can still
 * take that payment the same payment page is reused, so retrying never creates a second charge or a second order.
 */
export async function startPayment(token: string, origin: string | null): Promise<StartPaymentResult> {
  const order = await payableOrder(token);
  if (!order) return { ok: false, error: "NOT_PAYABLE" };
  if (order.payment_status === "paid") return { ok: false, error: "PAID" };
  if (order.payment_method !== "online" || order.payment_status !== "unpaid" || order.status === "cancelled") return { ok: false, error: "NOT_PAYABLE" };
  if (!(await onlinePaymentReady())) return { ok: false, error: "UNAVAILABLE" };

  const open = await supabaseAdmin.from("payments").select(PAYMENT_COLUMNS).eq("order_id", order.id).in("status", ["creating", "pending"]).maybeSingle();
  if (open.error) throw open.error;
  if (open.data?.intent_id) {
    let intent: Intent;
    try {
      intent = await fetchIntent(open.data.intent_id);
    } catch {
      return { ok: false, error: "FAILED" };
    }
    const result = await applyIntent(intent);
    if (result === "paid") return { ok: false, error: "PAID" };
    if (result === "pending") {
      const url = intent.redirect_url ?? open.data.redirect_url;
      return canContinue(intent.status) && url && url.startsWith("https://") ? { ok: true, url } : { ok: false, error: "PROCESSING" };
    }
    if (result !== "failed" && result !== "cancelled") return { ok: false, error: "FAILED" };
  } else if (open.data) {
    // A payment that never reached Ziina is closed after a minute so the customer can start again.
    if (Date.now() - new Date(open.data.created_at).getTime() < 60_000) return { ok: false, error: "BUSY" };
    await supabaseAdmin.from("payments").update({ status: "failed", error_message: "NOT_CREATED" }).eq("id", open.data.id).eq("status", "creating");
  }

  let amount: number;
  try {
    amount = toMinorUnits(order.total);
  } catch {
    return { ok: false, error: "UNAVAILABLE" };
  }
  if (amount < ZIINA_MIN_MINOR) return { ok: false, error: "UNAVAILABLE" };

  const created = await supabaseAdmin.from("payments").insert({ order_id: order.id, amount_minor: amount, currency: "AED", status: "creating" }).select("id").single();
  if (created.error) {
    // The database allows one open payment per order: another request got there first.
    if (created.error.code === "23505") return { ok: false, error: "BUSY" };
    throw created.error;
  }
  try {
    const parsed = intentSchema.safeParse(
      await ziina("POST", "/payment_intent", {
        amount,
        currency_code: "AED",
        message: `JA Chocolicious — ${order.order_number}`,
        ...returnUrls(returnBase(origin), token),
        test: false,
        allow_tips: false,
      }),
    );
    const intent = parsed.success ? parsed.data : null;
    const url = intent?.redirect_url ?? "";
    if (!intent || Math.round(intent.amount) !== amount || intent.currency_code.toUpperCase() !== "AED" || !url.startsWith("https://")) throw new ZiinaError("RESPONSE");
    const saved = await supabaseAdmin
      .from("payments")
      .update({ intent_id: intent.id, operation_id: intent.operation_id ?? null, redirect_url: url, status: "pending", provider_status: intent.status })
      .eq("id", created.data.id);
    if (saved.error) throw saved.error;
    return { ok: true, url };
  } catch (e) {
    // Ziina's own reason is kept with the attempt, so the dashboard can say what has to be fixed.
    const code = e instanceof ZiinaError ? (e.code === "AUTH" ? "AUTH" : e.providerCode ?? e.code) : "SAVE";
    if (!(e instanceof ZiinaError)) console.error("startPayment failed", e);
    await supabaseAdmin.from("payments").update({ status: "failed", error_message: code }).eq("id", created.data.id);
    return { ok: false, error: isShopAccountProblem(code) ? "SHOP_ACCOUNT" : "FAILED" };
  }
}

/** What is happening with an order's card payment right now, asking Ziina itself. */
export async function settleOpenPayment(orderId: string): Promise<PaymentNow> {
  const { data, error } = await supabaseAdmin.from("payments").select(PAYMENT_COLUMNS).eq("order_id", orderId).in("status", ["creating", "pending", "review"]).order("created_at", { ascending: false });
  if (error) throw error;
  // Money that needs checking must not have its order changed underneath it.
  if (data.some((p) => p.status === "review")) return "processing";
  const open = data[0];
  if (!open) return "none";
  if (!open.intent_id) return Date.now() - new Date(open.created_at).getTime() < 60_000 ? "processing" : "none";
  try {
    const intent = await fetchIntent(open.intent_id);
    const result = await applyIntent(intent);
    if (result === "paid") return "paid";
    if (result === "failed" || result === "cancelled") return "none";
    return result === "pending" && canContinue(intent.status) ? "open" : "processing";
  } catch (e) {
    // Not knowing is treated as "may be paying": the order is left alone.
    if (!(e instanceof ZiinaError)) console.error("settleOpenPayment failed", e);
    return "processing";
  }
}

/** The reason Ziina refused the newest payment, when it is one only the shop owner can fix. */
export async function shopAccountProblem(): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("payments").select("status, error_message").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data?.status === "failed" && isShopAccountProblem(data.error_message) ? data.error_message : null;
}

/** Asks Ziina directly about the order's latest payment and reports what the customer should see. */
export async function checkPayment(token: string): Promise<PaymentView> {
  const order = await payableOrder(token);
  if (!order || order.payment_method !== "online") return { state: "none", available: false };
  const available = await onlinePaymentReady();
  if (order.payment_status === "paid") return { state: "paid", available };

  const latest = await supabaseAdmin.from("payments").select(PAYMENT_COLUMNS).eq("order_id", order.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (latest.error) throw latest.error;
  const row = latest.data;
  if (!row) return { state: "awaiting", available };

  let status: string = row.status;
  let provider = row.provider_status;
  if (row.intent_id && row.status === "pending") {
    try {
      const intent = await fetchIntent(row.intent_id);
      status = await applyIntent(intent);
      provider = intent.status;
    } catch (e) {
      if (!(e instanceof ZiinaError)) console.error("checkPayment failed", e);
    }
  }
  const state: PayState =
    status === "paid" ? "paid"
    : status === "failed" ? "failed"
    : status === "cancelled" ? "cancelled"
    : status === "review" ? "review"
    : status === "pending" && provider === "pending" ? "processing"
    : "awaiting";
  return { state, available };
}

const eventSchema = z.object({ event: z.string().max(100), data: z.object({ id: z.string().min(1).max(200) }).passthrough() });

/**
 * Ziina's payment confirmation. The message is accepted only with a valid signature over the exact body; it is then
 * used only as a prompt: the payment is read again from Ziina before anything is recorded.
 */
export async function handleWebhook(rawBody: string, signature: string | null): Promise<Response> {
  const secret = process.env["ZIINA_WEBHOOK_SECRET"];
  if (!secret) return new Response("Not configured", { status: 503 });
  if (rawBody.length > 100_000 || !(await verifyZiinaSignature(rawBody, signature, secret))) return new Response("Invalid signature", { status: 401 });

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid body", { status: 400 });
  }
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success || parsed.data.event !== "payment_intent.status.updated") return Response.json({ received: true, ignored: true });

  const hash = await sha256Hex(rawBody);
  const seen = await supabaseAdmin.from("payment_events").select("id").eq("event_hash", hash).maybeSingle();
  if (seen.error) return new Response("Try again", { status: 500 });
  if (seen.data) return Response.json({ received: true, duplicate: true });

  const intentId = parsed.data.data.id;
  const known = await supabaseAdmin.from("payments").select("id").eq("intent_id", intentId).maybeSingle();
  if (known.error) return new Response("Try again", { status: 500 });
  let result = "unknown";
  let providerStatus: string | null = null;
  if (known.data) {
    try {
      const intent = await fetchIntent(intentId);
      providerStatus = intent.status;
      result = await applyIntent(intent);
    } catch (e) {
      if (!(e instanceof ZiinaError)) console.error("Ziina webhook failed", e);
      // Not recorded, so Ziina's retry is processed.
      return new Response("Try again", { status: 500 });
    }
  }
  const saved = await supabaseAdmin.from("payment_events").insert({ event_hash: hash, event: parsed.data.event, intent_id: intentId, provider_status: providerStatus, result });
  if (saved.error && saved.error.code !== "23505") console.error("payment event not recorded", saved.error);
  return Response.json({ received: true });
}
