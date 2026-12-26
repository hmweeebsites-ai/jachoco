import { buildPushPayload } from "@block65/webcrypto-web-push";
import { notifyOwner } from "@lovable.dev/email-js";
import { p256 } from "@noble/curves/nist.js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";
import { adminAlertPath, adminPushText, adminText, customerText, isOwnerDevice, isPushEndpoint, retryDelayMinutes, type NotificationData } from "./notify";

const SITE_URL = "https://jachoco.lovable.app";
type Delivery = Tables<"notification_deliveries">;
type Sub = Pick<Tables<"push_subscriptions">, "id" | "endpoint" | "p256dh" | "auth" | "audience" | "user_id">;
const SUB_COLUMNS = "id, endpoint, p256dh, auth, audience, user_id";
type Vapid = { subject: string; publicKey: string; privateKey: string };
type Outcome = { status: "sent" } | { status: "skipped" | "failed" | "retry"; error: string; quick?: true } | { status: "gone" };

function base64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The push signing keys, worked out from the VAPID_SEED backend secret: the private key is never stored in the
 * database and never leaves the server. Changing the secret means every device has to be enabled again.
 */
async function vapidKeys(): Promise<Vapid> {
  const seed = process.env["VAPID_SEED"];
  if (!seed) throw new Error("VAPID_SEED is not set");
  const privateKey = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ja-vapid-v1:${seed}`)));
  return { subject: SITE_URL, publicKey: base64Url(p256.getPublicKey(privateKey, false)), privateKey: base64Url(privateKey) };
}

export async function pushPublicKey(): Promise<string> {
  return (await vapidKeys()).publicKey;
}

type PushMessage = { title: string; body: string; url: string; tag: string; lang: string };

/** A busy or failing push service is asked once more straight away; anything still failing is retried later. */
async function sendPush(sub: Sub, message: PushMessage, vapid: Vapid): Promise<Outcome> {
  const first = await pushOnce(sub, message, vapid);
  if (first.status !== "retry" || !first.quick) return first;
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return pushOnce(sub, message, vapid);
}

async function pushOnce(sub: Sub, message: PushMessage, vapid: Vapid): Promise<Outcome> {
  try {
    const request = await buildPushPayload(
      { data: message, options: { ttl: 86_400, urgency: "high" } },
      { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      vapid,
    );
    const res = await fetch(sub.endpoint, { ...request, signal: AbortSignal.timeout(8000) });
    if (res.ok) return { status: "sent" };
    if (res.status === 404 || res.status === 410) return { status: "gone" };
    const error = `Push service answered ${res.status}: ${(await res.text()).slice(0, 200)}`;
    return res.status === 429 || res.status >= 500 ? { status: "retry", error, quick: true } : { status: "failed", error };
  } catch (e) {
    return { status: "retry", error: e instanceof Error ? e.message : "Push request failed" };
  }
}

const EMAIL_RETRY = new Set(["rate_limited", "queue_unavailable", "request_failed", "owner_unavailable"]);

async function sendOwnerEmail(subject: string, text: string, key: string): Promise<Outcome> {
  const result = await notifyOwner({ subject, text }, { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: key });
  if (result.sent) return { status: "sent" };
  return { status: EMAIL_RETRY.has(result.reason) ? "retry" : "failed", error: `${result.reason}: ${result.message}`.slice(0, 300) };
}

function lang(value: string): "en" | "ar" {
  return value === "ar" ? "ar" : "en";
}

/** adminIds is null when the list of admins could not be read: admin alerts then wait rather than go unchecked. */
async function deliver(row: Delivery, subs: Map<string, Sub>, vapid: Vapid | null, adminIds: Set<string> | null): Promise<Outcome> {
  const data = row.payload as NotificationData;
  const forAdmin = row.audience === "admin";
  const text = forAdmin ? adminText(row.kind, data, lang(row.lang)) : customerText(row.kind, data, lang(row.lang));
  if (row.channel === "push") {
    const sub = row.subscription_id ? subs.get(row.subscription_id) : undefined;
    if (!sub) return { status: "skipped", error: "This device is no longer registered" };
    if (!vapid) return { status: "retry", error: "Push keys are not available" };
    if (forAdmin) {
      if (!adminIds) return { status: "retry", error: "The admin list could not be checked" };
      // A device whose owner is no longer an admin is forgotten and receives nothing.
      if (!isOwnerDevice(sub, adminIds)) return { status: "gone" };
      const message = adminPushText(row.kind, data, lang(row.lang));
      return sendPush(sub, { ...message, url: adminAlertPath(row.order_id), tag: row.dedupe_key, lang: row.lang }, vapid);
    }
    return sendPush(sub, { ...text, url: `/order/${data.token ?? ""}`, tag: row.dedupe_key, lang: row.lang }, vapid);
  }
  if (row.channel === "email_admin") {
    const link = row.order_id ? `${SITE_URL}/admin/orders/${row.order_id}` : `${SITE_URL}/admin/products`;
    return sendOwnerEmail(text.title, `${text.title}\n${text.body}\n\n${link}`, `notification-${row.id}`);
  }
  // Customer email and WhatsApp are not connected yet: nothing is sent and nothing is pretended.
  return { status: "skipped", error: "This channel is not set up yet" };
}

async function record(row: Delivery, outcome: Outcome) {
  if (outcome.status === "gone") {
    // The browser removed its registration: forget the device (its waiting deliveries go with it).
    if (row.subscription_id) await supabaseAdmin.from("push_subscriptions").delete().eq("id", row.subscription_id);
    return;
  }
  const now = new Date();
  let patch: Partial<Delivery>;
  if (outcome.status === "sent") patch = { status: "sent", sent_at: now.toISOString(), last_error: null };
  else if (outcome.status === "retry") {
    const wait = retryDelayMinutes(row.attempts);
    patch = wait === null ? { status: "failed", last_error: outcome.error } : { status: "pending", last_error: outcome.error, next_attempt_at: new Date(now.getTime() + wait * 60_000).toISOString() };
  } else patch = { status: outcome.status, last_error: outcome.error };
  const { error } = await supabaseAdmin.from("notification_deliveries").update({ ...patch, locked_until: null }).eq("id", row.id);
  if (error) console.error("notification delivery could not be recorded", error);
}

export type DispatchResult = { sent: number; retrying: number; failed: number };

/**
 * Sends every delivery that is due. Each one is claimed by a single run, so two runs at the same time never send
 * the same alert twice; a delivery that fails is tried again later and given up after six attempts.
 */
export async function dispatchNotifications(limit = 30): Promise<DispatchResult> {
  const result: DispatchResult = { sent: 0, retrying: 0, failed: 0 };
  const { data: rows, error } = await supabaseAdmin.rpc("claim_notification_deliveries", { _limit: limit });
  if (error) {
    console.error("claim_notification_deliveries failed", error);
    return result;
  }
  if (!rows || rows.length === 0) return result;
  const subIds = [...new Set(rows.map((r) => r.subscription_id).filter((id): id is string => !!id))];
  const subs = new Map<string, Sub>();
  let vapid: Vapid | null = null;
  let adminIds: Set<string> | null = null;
  if (subIds.length > 0) {
    const found = await supabaseAdmin.from("push_subscriptions").select(SUB_COLUMNS).in("id", subIds);
    for (const s of found.data ?? []) subs.set(s.id, s);
    const admins = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
    if (admins.data) adminIds = new Set(admins.data.map((r) => r.user_id));
    vapid = await vapidKeys().catch((e: unknown) => {
      console.error("push keys failed", e);
      return null;
    });
  }
  // At most five requests at a time: the server allows six in flight per call.
  for (let i = 0; i < rows.length; i += 5) {
    const chunk = rows.slice(i, i + 5);
    const outcomes = await Promise.all(chunk.map((row) => deliver(row, subs, vapid, adminIds).catch((e: unknown): Outcome => ({ status: "retry", error: e instanceof Error ? e.message : "Send failed" }))));
    await Promise.all(chunk.map((row, n) => record(row, outcomes[n] ?? { status: "retry", error: "No result" })));
    for (const o of outcomes) {
      if (o.status === "sent") result.sent += 1;
      else if (o.status === "retry") result.retrying += 1;
      else if (o.status === "failed") result.failed += 1;
    }
  }
  return result;
}

/** Old finished deliveries are removed so the log does not grow forever. */
export async function pruneDeliveries() {
  const before = new Date(Date.now() - 60 * 86_400_000).toISOString();
  await supabaseAdmin.from("notification_deliveries").delete().in("status", ["sent", "skipped", "failed"]).lt("created_at", before);
}

export type PushSubscriptionInput = { endpoint: string; p256dh: string; auth: string; lang: "en" | "ar" };

export async function saveAdminDevice(userId: string, sub: PushSubscriptionInput): Promise<{ ok: boolean }> {
  if (!isPushEndpoint(sub.endpoint)) return { ok: false };
  const { error } = await supabaseAdmin
    .from("push_subscriptions")
    .upsert({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, lang: sub.lang, audience: "admin", user_id: userId, order_id: null }, { onConflict: "endpoint" });
  if (error) console.error("saveAdminDevice failed", error);
  return { ok: !error };
}

/** A customer's browser asks for updates about one order; the order link's token is what proves it is theirs. */
export async function saveOrderDevice(token: string, sub: PushSubscriptionInput): Promise<{ ok: boolean }> {
  if (!isPushEndpoint(sub.endpoint)) return { ok: false };
  const order = await supabaseAdmin.from("orders").select("id").eq("public_token", token).maybeSingle();
  if (!order.data) return { ok: false };
  const existing = await supabaseAdmin.from("push_subscriptions").select("id, endpoint, audience").eq("order_id", order.data.id);
  const rows = existing.data ?? [];
  if (rows.length >= 5 && !rows.some((r) => r.endpoint === sub.endpoint)) return { ok: false };
  // A device already registered for the dashboard keeps that registration.
  const taken = await supabaseAdmin.from("push_subscriptions").select("audience").eq("endpoint", sub.endpoint).maybeSingle();
  if (taken.data?.audience === "admin") return { ok: true };
  const { error } = await supabaseAdmin
    .from("push_subscriptions")
    .upsert({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, lang: sub.lang, audience: "order", user_id: null, order_id: order.data.id }, { onConflict: "endpoint" });
  if (error) console.error("saveOrderDevice failed", error);
  return { ok: !error };
}

export async function removeDevice(endpoint: string) {
  await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

export type TestResult = { ok: boolean; detail: string };

/** Sends one real test through a channel and reports what actually happened. */
export async function sendTest(channel: "in_app" | "push" | "email", userId: string, language: "en" | "ar"): Promise<TestResult> {
  const id = crypto.randomUUID();
  if (channel === "in_app") {
    const { error } = await supabaseAdmin.from("notifications").insert({ kind: "test", dedupe_key: `test:${id}`, data: {} });
    return { ok: !error, detail: error ? error.message : "" };
  }
  const text = adminText("test", {}, language);
  if (channel === "email") {
    const out = await sendOwnerEmail(text.title, text.body, `notification-test-${id}`);
    return { ok: out.status === "sent", detail: "error" in out ? out.error : "" };
  }
  const { data: subs } = await supabaseAdmin.from("push_subscriptions").select(SUB_COLUMNS).eq("audience", "admin").eq("user_id", userId).limit(10);
  if (!subs || subs.length === 0) return { ok: false, detail: "NO_DEVICE" };
  const vapid = await vapidKeys();
  const message = adminPushText("test", {}, language);
  const outcomes: Outcome[] = [];
  // One at a time keeps within the server's limit of requests in flight.
  for (const s of subs) outcomes.push(await sendPush(s, { ...message, url: "/admin/notifications", tag: `test:${id}`, lang: language }, vapid));
  const gone = subs.filter((_, n) => outcomes[n]?.status === "gone").map((s) => s.id);
  if (gone.length > 0) await supabaseAdmin.from("push_subscriptions").delete().in("id", gone);
  const sent = outcomes.filter((o) => o.status === "sent").length;
  const problem = outcomes.find((o) => "error" in o);
  return { ok: sent > 0, detail: sent > 0 ? String(sent) : problem && "error" in problem ? problem.error : "NO_DEVICE" };
}
