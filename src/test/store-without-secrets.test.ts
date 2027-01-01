import { afterEach, describe, expect, it, vi } from "vitest";
import { createOwner, loadStoreData, ownerExists, placeOrder, type PlaceOrderInput } from "@/lib/store.server";

const ADDRESS = "https://shop.example.supabase.co";
const PUBLIC_KEY = "sb_publishable_test";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function hostWithoutServerVariables() {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("VITE_SUPABASE_URL", ADDRESS);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", PUBLIC_KEY);
  const calls: { url: string; key: string | null }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), key: new Headers(init?.headers).get("apikey") });
    return new Response("[]", { headers: { "content-type": "application/json" } });
  });
  return calls;
}

describe("a host with no server variables", () => {
  it("still loads the shop, using only the public key", async () => {
    const calls = hostWithoutServerVariables();

    const store = await loadStoreData();

    expect(store.onlinePayment).toBe(false);
    expect(calls.map((c) => new URL(c.url).pathname).sort()).toEqual([
      "/rest/v1/categories",
      "/rest/v1/delivery_zones",
      "/rest/v1/products",
    ]);
    expect(calls.every((c) => c.url.startsWith(ADDRESS) && c.key === PUBLIC_KEY)).toBe(true);
  });

  it("takes no order and writes nothing", async () => {
    const calls = hostWithoutServerVariables();

    const result = await placeOrder({} as PlaceOrderInput);

    expect(result).toEqual({ ok: false, error: "ONLINE_UNAVAILABLE" });
    expect(calls).toEqual([]);
  });

  it("never offers to create the owner account", async () => {
    const calls = hostWithoutServerVariables();

    expect(await ownerExists()).toBe(true);
    expect(await createOwner("a-long-password")).toEqual({ ok: false, error: "EXISTS" });
    expect(calls).toEqual([]);
  });
});
