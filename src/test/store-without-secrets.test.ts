import { afterEach, describe, expect, it, vi } from "vitest";
import { createOwner, downloadMedia, loadStoreData, ownerExists, placeOrder, type PlaceOrderInput } from "@/lib/store.server";
import { connectWebhook, handleWebhook, WEBHOOK_URL } from "@/lib/ziina.server";
import { createHmac } from "node:crypto";

const ADDRESS = "https://shop.example.supabase.co";
const PUBLIC_KEY = "sb_publishable_test";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Call = { url: string; key: string | null; body: Record<string, unknown> };

/** A host like the Cloudflare copy: no master key. Answers stand in for the database and Ziina. */
function host(ziinaKey: string, answers: Record<string, unknown> = {}) {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("ZIINA_API_KEY", ziinaKey);
  vi.stubEnv("ZIINA_WEBHOOK_SECRET", "");
  vi.stubEnv("VITE_SUPABASE_URL", ADDRESS);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", PUBLIC_KEY);
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    calls.push({ url, key: new Headers(init?.headers).get("apikey"), body });
    const path = new URL(url).pathname.replace(/^.*\//, "");
    const action = (body["p"] as { action?: string } | undefined)?.action;
    const answer = answers[action ?? path] ?? (path === "shop_config" ? { settings: {}, payment: {}, customerAlerts: null, serverKnown: false } : []);
    return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  });
  return calls;
}

const ORDER: PlaceOrderInput = {
  lines: [{ productId: "00000000-0000-4000-8000-000000000001", quantity: 1, choices: [] }], zoneId: null, code: null,
  name: "Test Customer", phone: "+971500000000", email: null, area: "Al Barsha", villa: "1",
  locationUrl: "https://maps.example/x", address: "", notes: "", paymentMethod: "online", language: "en",
};

describe("a host with no master key", () => {
  it("loads the shop using only the public key", async () => {
    const calls = host("");

    const store = await loadStoreData();

    expect(store.onlinePayment).toBe(false);
    expect(calls.every((c) => c.url.startsWith(ADDRESS) && c.key === PUBLIC_KEY)).toBe(true);
  });

  it("takes no order and writes nothing without the Ziina key, since card is the only way to pay", async () => {
    const calls = host("");

    expect(await placeOrder(ORDER)).toEqual({ ok: false, error: "ONLINE_UNAVAILABLE" });
    expect(calls).toEqual([]);
  });

  it("places an order and opens the payment page with the Ziina key and the public key alone", async () => {
    const calls = host("ziina-test-key", {
      shop_config: { settings: {}, payment: { webhook_url: WEBHOOK_URL, webhook_registered_at: "2026-12-21T00:00:00Z", online_enabled: true }, customerAlerts: null, serverKnown: true },
      place_order: { ok: true, public_token: "11111111-1111-4111-8111-111111111111", order_number: "JA-1" },
      payment_state: { order: { order_number: "JA-1", total: 118, status: "new", payment_method: "online", payment_status: "unpaid" }, payments: [] },
      begin: { id: "22222222-2222-4222-8222-222222222222", amount: 11800 },
      attach: { ok: true },
      payment_intent: { id: "pi_1", amount: 11800, currency_code: "AED", status: "requires_payment_instrument", redirect_url: "https://pay.ziina.com/x" },
    });

    const result = await placeOrder(ORDER);

    expect(result).toEqual({ ok: true, token: "11111111-1111-4111-8111-111111111111", orderNumber: "JA-1", payUrl: "https://pay.ziina.com/x" });
    const toDatabase = calls.filter((c) => c.url.startsWith(ADDRESS));
    expect(toDatabase.every((c) => c.key === PUBLIC_KEY)).toBe(true);
    // No price is sent with the order.
    const sent = toDatabase.find((c) => c.url.endsWith("/rpc/place_order"))!.body["p"] as Record<string, unknown>;
    expect(Object.keys(sent).filter((k) => /total|price|fee|amount/i.test(k))).toEqual([]);
  });

  it("never offers to create the owner account", async () => {
    const calls = host("");

    expect(await ownerExists()).toBe(true);
    expect(await createOwner("a-long-password")).toEqual({ ok: false, error: "EXISTS" });
    expect(calls).toEqual([]);
  });
});

describe("pictures on a host with no master key", () => {
  it("are read with the public key", async () => {
    const calls = host("");

    const { error } = await downloadMedia("products/a.jpg");

    expect(error).toBeNull();
    expect(calls.map((c) => [c.url, c.key])).toEqual([[`${ADDRESS}/storage/v1/object/media/products/a.jpg`, PUBLIC_KEY]]);
  });
});

describe("payment confirmations across hosts", () => {
  it("are accepted by another host with the same Ziina key, whatever other settings it has", async () => {
    // One host connects the confirmations with Ziina.
    const calls = host("ziina-test-key", { webhook: { success: true }, webhook_registered: { ok: true } });
    await connectWebhook();
    const secret = String(calls.find((c) => c.url.endsWith("/api/webhook"))!.body["secret"]);
    const body = JSON.stringify({ event: "connection.check", data: { id: "x" } });
    const signed = createHmac("sha256", secret).update(body).digest("hex");

    // The confirmation then arrives at a host whose own webhook setting is something else.
    vi.stubEnv("ZIINA_WEBHOOK_SECRET", "something-else");

    expect((await handleWebhook(body, signed)).status).toBe(200);
    expect((await handleWebhook(body, "0".repeat(64))).status).toBe(401);
  });
});
