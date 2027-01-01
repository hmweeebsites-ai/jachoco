// @vitest-environment node
// The database prices every quote and order, so the shop's price rules are tested on the database function itself.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { testDatabase } from "./test-database";

let db: PGlite;
beforeAll(async () => {
  db = await testDatabase();
}, 60_000);

let n = 0;
async function product(over: Record<string, unknown> = {}): Promise<string> {
  const row = { price: 68, stock: 5, is_active: true, options: [], allows_logo: false, custom_price: null, ...over };
  const r = await db.query<{ id: string }>(
    `insert into public.products (slug, name_en, name_ar, price, stock, is_active, options, allows_logo, custom_price)
     values ($1, 'Crunchy', 'كرانشي', $2, $3, $4, $5, $6, $7) returning id`,
    [`test-${++n}`, row.price, row.stock, row.is_active, JSON.stringify(row.options), row.allows_logo, row.custom_price],
  );
  return r.rows[0]!.id;
}
async function zone(fee: number, freeOver: number | null = null): Promise<string> {
  const r = await db.query<{ id: string }>("insert into public.delivery_zones (name_en, name_ar, fee, free_over) values ('Dubai', 'دبي', $1, $2) returning id", [fee, freeOver]);
  return r.rows[0]!.id;
}
async function code(over: { kind?: string; value?: number; min_order?: number; ends_at?: string | null } = {}): Promise<string> {
  const name = `CODE${++n}`;
  await db.query("insert into public.discounts (code, kind, value, min_order, ends_at) values ($1, $2, $3, $4, $5)", [
    name, over.kind ?? "percent", over.value ?? 10, over.min_order ?? 0, over.ends_at ?? null,
  ]);
  return name;
}

type Priced = Record<string, unknown> & { items: Record<string, unknown>[] };
async function price(lines: Record<string, unknown>[], zoneId: string | null = null, discountCode: string | null = null): Promise<Priced> {
  const r = await db.query<{ r: Priced }>("select public.price_order($1::jsonb, $2, $3) r", [JSON.stringify(lines), zoneId, discountCode]);
  return r.rows[0]!.r;
}
const LOGO = "customer-logos/00000000-0000-4000-8000-000000000001.png";

describe("order pricing in the database", () => {
  it("charges 68 AED per box plus the zone's delivery fee", async () => {
    const r = await price([{ productId: await product(), quantity: 2, choices: [] }], await zone(20));
    expect(r).toMatchObject({ ok: true, subtotal: 136, discountAmount: 0, deliveryFee: 20, total: 156 });
  });

  it("adds the flat 50 AED delivery fee to the order total", async () => {
    const r = await price([{ productId: await product(), quantity: 2, choices: [] }], await zone(50));
    expect(r).toMatchObject({ ok: true, subtotal: 136, deliveryFee: 50, total: 186 });
  });

  it("refuses more boxes than are in stock, across all lines", async () => {
    const id = await product();
    expect(await price([{ productId: id, quantity: 6, choices: [] }])).toEqual({ ok: false, error: "OUT_OF_STOCK", productId: id });
    expect(await price([{ productId: id, quantity: 3, choices: [] }, { productId: id, quantity: 3, choices: [] }])).toMatchObject({ error: "OUT_OF_STOCK" });
  });

  it("refuses a product the admin has hidden", async () => {
    const r = await price([{ productId: await product({ is_active: false }), quantity: 1, choices: [] }]);
    expect(r).toMatchObject({ ok: false, error: "UNAVAILABLE" });
  });

  it("refuses a negative or zero quantity", async () => {
    const id = await product();
    for (const quantity of [-1, 0, 1.5]) await expect(price([{ productId: id, quantity, choices: [] }])).rejects.toThrow("INVALID_ORDER");
  });

  it("applies a percentage code to the products, not the delivery fee", async () => {
    const r = await price([{ productId: await product(), quantity: 2, choices: [] }], await zone(20), await code());
    expect(r).toMatchObject({ ok: true, discountAmount: 13.6, deliveryFee: 20, total: 142.4 });
  });

  it("never lets a fixed code take off more than the products cost", async () => {
    const r = await price([{ productId: await product(), quantity: 1, choices: [] }], await zone(20), await code({ kind: "fixed", value: 100 }));
    expect(r).toMatchObject({ ok: true, discountAmount: 68, total: 20 });
  });

  it("ignores an expired code and one below its minimum order", async () => {
    const lines = [{ productId: await product(), quantity: 1, choices: [] }];
    const z = await zone(20);
    expect(await price(lines, z, await code({ ends_at: "2020-01-01T00:00:00Z" }))).toMatchObject({ ok: true, discountAmount: 0, discountProblem: "EXPIRED", total: 88 });
    expect(await price(lines, z, await code({ min_order: 100 }))).toMatchObject({ ok: true, discountAmount: 0, discountProblem: "MIN_ORDER" });
  });

  it("makes delivery free once the order reaches the zone's free-delivery amount", async () => {
    const r = await price([{ productId: await product(), quantity: 3, choices: [] }], await zone(20, 200));
    expect(r).toMatchObject({ ok: true, subtotal: 204, deliveryFee: 0, total: 204 });
  });

  it("adds the price of a chosen option to each box", async () => {
    const id = await product({ options: [{ name_en: "Size", name_ar: "الحجم", choices: [{ label_en: "Regular", label_ar: "عادي", price_delta: 0 }, { label_en: "Large", label_ar: "كبير", price_delta: 30 }] }] });
    const r = await price([{ productId: id, quantity: 2, choices: [1] }]);
    expect(r).toMatchObject({ ok: true, subtotal: 196, total: 196, items: [{ options_en: "Size: Large", unit_price: 98 }] });
  });

  it("keeps a customer's logo and special request only on Custom Tray orders", async () => {
    const line = { quantity: 1, choices: [], custom: true, logoPath: LOGO, note: " Gold ribbon " };
    expect(await price([{ ...line, productId: await product() }])).toMatchObject({ ok: true, items: [{ logo_path: "", custom_note: "" }] });
    const tray = await product({ allows_logo: true, custom_price: 90 });
    expect(await price([{ ...line, productId: tray }], await zone(20))).toMatchObject({
      ok: true, items: [{ logo_path: LOGO, custom_note: "Gold ribbon", unit_price: 90, options_en: "Custom Tray" }], total: 110,
    });
  });

  it("refuses a Custom Tray order without the customer's logo", async () => {
    const id = await product({ allows_logo: true, custom_price: 68 });
    expect(await price([{ productId: id, quantity: 1, choices: [], custom: true }])).toEqual({ ok: false, error: "LOGO_REQUIRED", productId: id });
  });

  it("keeps Custom Tray unavailable until the admin sets its price", async () => {
    const id = await product({ allows_logo: true });
    expect(await price([{ productId: id, quantity: 1, choices: [], custom: true, logoPath: LOGO }])).toEqual({ ok: false, error: "CUSTOM_UNAVAILABLE", productId: id });
  });

  it("charges the Regular Tray price for a regular order and the Custom Tray price for a custom one", async () => {
    const tray = await product({ price: 255, custom_price: 300, allows_logo: true });
    expect(await price([{ productId: tray, quantity: 1, choices: [], logoPath: LOGO, note: "x" }])).toMatchObject({ total: 255, items: [{ logo_path: "", custom_note: "" }] });
    expect(await price([{ productId: tray, quantity: 2, choices: [], custom: true, logoPath: LOGO }])).toMatchObject({ total: 600 });
  });
});
