// How the server reaches the database for shop, order and payment work: with the publishable key only.
// The database's own functions decide what that key may do.
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/** The master key is only needed for the owner's account and sending alerts. A host may not have it. */
export const hasServiceKey = () => Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);

/** The address and publishable key are public, so the copies built into the app stand in when a host sets no variables. */
export function publicClient() {
  const key: string = process.env["SUPABASE_PUBLISHABLE_KEY"] || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  const url: string = process.env["SUPABASE_URL"] || import.meta.env["VITE_SUPABASE_URL"];
  return createClient<Database>(url, key, {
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

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const encode = (text: string) => new TextEncoder().encode(text);

/**
 * A secret worked out from the Ziina key (which cannot be worked back from it), one for each purpose, so every host
 * with that key arrives at the same value and needs no extra setting. Null without a Ziina key.
 */
async function fromZiinaKey(purpose: string): Promise<string | null> {
  const ziina = process.env["ZIINA_API_KEY"];
  if (!ziina) return null;
  const key = await crypto.subtle.importKey("raw", encode(ziina), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encode(purpose)));
}

/** Proves to the database that a payment record comes from this server. */
export const serverKey = () => fromZiinaKey("ja-server-key-v1");

/** Ziina signs its payment confirmations with this, once the confirmations are connected. */
export const webhookSecret = () => fromZiinaKey("ja-webhook-v1");

/** What the database stores to recognise the server key. */
export async function serverKeyHash(key: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encode(key)));
}

/** Records something only the server may record. The database refuses it without the server key. */
export async function serverAction<T = Record<string, unknown>>(action: string, fields: Record<string, unknown>): Promise<T> {
  const key = await serverKey();
  if (!key) throw new Error("ZIINA_API_KEY is not set");
  const { data, error } = await publicClient().rpc("server_action", { _key: key, p: { ...fields, action } as unknown as Json });
  if (error) throw error;
  return data as T;
}

export type ShopConfig = {
  settings: unknown;
  payment: { webhook_url: string | null; webhook_registered_at: string | null; online_enabled: boolean | null };
  customerAlerts: unknown;
  /** True when the database recognises this host's server key. */
  serverKnown: boolean;
};

export async function shopConfig(): Promise<ShopConfig> {
  const key = await serverKey();
  const { data, error } = await publicClient().rpc("shop_config", key ? { _key: key } : {});
  if (error) throw error;
  return data as unknown as ShopConfig;
}
