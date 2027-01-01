// @vitest-environment node
// What someone holding only the public key can and cannot do with the order and payment functions.
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { testDatabase } from "./test-database";

const SERVER_KEY = "test-server-key";
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

let db: PGlite;
let productId: string;
let zoneId: string;

beforeAll(async () => {
  db = await testDatabase();
  await db.exec(`select set_config('test.role', 'service_role', false); select public.set_server_key('${hash(SERVER_KEY)}'); select set_config('test.role', '', false);`);
  await db.exec(`update public.payment_settings set data = data || '{"webhook_url":"x","webhook_registered_at":"2026-12-21T00:00:00Z"}' where id = 1`);
  await db.exec(`update public.notification_settings set data = '{"admin":{"email":{"enabled":true,"events":{"new_order":true,"paid":true}}}}' where id = 1`);
  productId = (await db.query<{ id: string }>("insert into public.products (slug, name_en, name_ar, price, stock) values ('fn-box', 'Box', 'صندوق', 68, 20) returning id")).rows[0]!.id;
  zoneId = (await db.query<{ id: string }>("insert into public.delivery_zones (name_en, name_ar, fee) values ('Test', 'تجربة', 50) returning id")).rows[0]!.id;
}, 60_000);

/** Runs as a visitor holding the public key. */
async function visitor<T>(sql: string, params: unknown[] = []): Promise<T> {
  await db.exec("set role anon");
  try {
    return (await db.query<{ r: T }>(sql, params)).rows[0]!.r;
  } finally {
    await db.exec("reset role");
  }
}
const order = (over: Record<string, unknown> = {}) => ({
  lines: [{ productId, quantity: 2, choices: [] }], zoneId, code: null, name: "Test Customer", phone: "+971500000000", email: null,
  area: "Al Barsha", villa: "1", locationUrl: "https://maps.example/x", address: "", notes: "", language: "en", paymentMethod: "online", ...over,
});
type Placed = { ok: boolean; public_token: string; order_number: string; error?: string };
const place = (p: Record<string, unknown>) => visitor<Placed>("select public.place_order($1::jsonb) r", [JSON.stringify(p)]);
const action = (fields: Record<string, unknown>, key = SERVER_KEY) =>
  visitor<Record<string, unknown>>("select public.server_action($1, $2::jsonb) r", [key, JSON.stringify(fields)]);
const row = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;

describe("ordering with the public key only", () => {
  it("prices the order from the shop's own rows, whatever the caller sends", async () => {
    const placed = await place(order({ total: 1, subtotal: 1, discountAmount: 500, deliveryFee: 0, lines: [{ productId, quantity: 2, choices: [], price: 1, unit_price: 1 }] }));
    const saved = await row<{ total: string; payment_status: string }>("select total, payment_status from public.orders where public_token = $1", [placed.public_token]);
    expect(Number(saved.total)).toBe(186);
    expect(saved.payment_status).toBe("unpaid");
  });

  it("keeps the order writers and the tables closed to visitors", async () => {
    await expect(visitor("select public.create_order('{}'::jsonb) r")).rejects.toThrow("permission denied");
    await expect(visitor("select public.apply_payment_result('x', 'completed', 1, 'AED', '{}') r")).rejects.toThrow("permission denied");
    await expect(visitor("select public.set_server_key($1) r", [hash("mine")])).rejects.toThrow("permission denied");
    expect(await visitor("select count(*)::int r from public.orders")).toBe(0);
  });

  it("never marks an order paid without the server's key", async () => {
    const placed = await place(order());
    await expect(action({ action: "begin", token: placed.public_token }, "guess")).rejects.toThrow("FORBIDDEN");
    await expect(action({ action: "result", intent_id: "forged", status: "completed", amount: 18600, currency: "AED" }, hash(SERVER_KEY))).rejects.toThrow("FORBIDDEN");
  });

  it("marks the order paid once on a matching result from the server, and holds back a wrong amount", async () => {
    const pay = async (intent: string, amount: number) => {
      const placed = await place(order());
      const started = await action({ action: "begin", token: placed.public_token });
      expect(started["amount"]).toBe(18600);
      await action({ action: "attach", id: started["id"], intent_id: intent, url: "https://pay.example", status: "requires_payment_instrument" });
      const result = () => action({ action: "result", intent_id: intent, status: "completed", amount, currency: "AED", details: {} });
      const first = await result();
      const again = await result();
      const saved = await row<{ payment_status: string }>("select payment_status from public.orders where public_token = $1", [placed.public_token]);
      return { first: first["result"], again: again["result"], saved: saved.payment_status };
    };
    expect(await pay("intent-right", 18600)).toEqual({ first: "paid", again: "paid", saved: "paid" });
    expect(await pay("intent-short", 100)).toEqual({ first: "review", again: "review", saved: "unpaid" });
  });

  it("updates the same unpaid order on a retry, and never makes two from one submission", async () => {
    const checkoutKey = crypto.randomUUID();
    const first = await place(order({ checkoutKey }));
    const twin = await place(order({ checkoutKey }));
    expect(twin.order_number).toBe(first.order_number);
    const { id } = await row<{ id: string }>("select id from public.orders where public_token = $1", [first.public_token]);
    const retry = await place(order({ checkoutKey, previousOrderId: id, reuse: true, lines: [{ productId, quantity: 3, choices: [] }] }));
    expect(retry.order_number).toBe(first.order_number);
    expect(Number((await row<{ total: string }>("select total from public.orders where id = $1", [id])).total)).toBe(254);
  });

  it("asks the main site to send the alert for a new order, with a one-time number", async () => {
    await db.exec("delete from net.sent");
    await place(order());
    const sent = await row<{ url: string; headers: Record<string, string> }>("select url, headers from net.sent limit 1");
    expect(sent.url).toBe("https://jachoco.lovable.app/api/public/notifications/dispatch");
    expect((await row<{ n: number }>("select count(*)::int n from public.alert_pings where id = $1", [sent.headers["x-alert-ping"]])).n).toBe(1);
  });

  it("allows a logo upload only for a name the server approved", async () => {
    const path = `customer-logos/${crypto.randomUUID()}.png`;
    const upload = () => visitor("insert into storage.objects (bucket_id, name) values ('media', $1) returning name r", [path]);
    await db.exec("grant usage on schema storage to anon; grant insert, select on storage.objects to anon; grant usage on sequence storage.objects_id_seq to anon");
    await db.exec("drop policy if exists \"test read\" on storage.objects; create policy \"test read\" on storage.objects for select to anon using (true)");
    await expect(upload()).rejects.toThrow("row-level security");
    await action({ action: "allow_upload", path });
    expect(await upload()).toBe(path);
  });
});
