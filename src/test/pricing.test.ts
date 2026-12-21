import { describe, expect, it } from "vitest";
import { fillNames } from "@/lib/format";
import { normalizeUaePhone, orderSchema } from "@/lib/checkout-schema";
import { DEFAULT_SETTINGS, bankTransferText } from "@/lib/settings";
import { computeOrderTotals, type PricingDiscount, type PricingProduct, type PricingZone } from "@/lib/pricing";

const box: PricingProduct = { id: "p1", name_en: "Crunchy", name_ar: "كرانشي", price: 68, stock: 5, is_active: true, options: [], images: [] };
const zone: PricingZone = { id: "z1", name_en: "Dubai", name_ar: "دبي", fee: 20, free_over: null };
const now = new Date("2026-12-21T10:00:00Z");
const code = (over: Partial<PricingDiscount>): PricingDiscount => ({
  id: "d1", code: "AJ10", kind: "percent", value: 10, min_order: 0, starts_at: null, ends_at: null, max_uses: null, used_count: 0, is_active: true, ...over,
});

describe("order pricing", () => {
  it("charges 68 AED per box plus the zone's delivery fee", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 2, choices: [] }], products: [box], zone, now });
    expect(r).toMatchObject({ ok: true, subtotal: 136, discountAmount: 0, deliveryFee: 20, total: 156 });
  });

  it("refuses more boxes than are in stock", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 6, choices: [] }], products: [box], zone, now });
    expect(r).toEqual({ ok: false, error: "OUT_OF_STOCK", productId: "p1" });
  });

  it("refuses a product the admin has hidden", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [] }], products: [{ ...box, is_active: false }], zone, now });
    expect(r).toMatchObject({ ok: false, error: "UNAVAILABLE" });
  });

  it("applies a percentage code to the products, not the delivery fee", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 2, choices: [] }], products: [box], zone, discount: code({}), now });
    expect(r).toMatchObject({ ok: true, discountAmount: 13.6, deliveryFee: 20, total: 142.4 });
  });

  it("never lets a fixed code take off more than the products cost", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [] }], products: [box], zone, discount: code({ kind: "fixed", value: 100 }), now });
    expect(r).toMatchObject({ ok: true, discountAmount: 68, total: 20 });
  });

  it("ignores an expired code and one below its minimum order", () => {
    const lines = [{ productId: "p1", quantity: 1, choices: [] }];
    const expired = computeOrderTotals({ lines, products: [box], zone, discount: code({ ends_at: "2026-12-01T00:00:00Z" }), now });
    expect(expired).toMatchObject({ ok: true, discountAmount: 0, discountProblem: "EXPIRED", total: 88 });
    const small = computeOrderTotals({ lines, products: [box], zone, discount: code({ min_order: 100 }), now });
    expect(small).toMatchObject({ ok: true, discountAmount: 0, discountProblem: "MIN_ORDER" });
  });

  it("makes delivery free once the order reaches the zone's free-delivery amount", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 3, choices: [] }], products: [box], zone: { ...zone, free_over: 200 }, now });
    expect(r).toMatchObject({ ok: true, subtotal: 204, deliveryFee: 0, total: 204 });
  });

  it("adds the price of a chosen option to each box", () => {
    const withSize: PricingProduct = { ...box, options: [{ name_en: "Size", name_ar: "الحجم", choices: [{ label_en: "Regular", label_ar: "عادي", price_delta: 0 }, { label_en: "Large", label_ar: "كبير", price_delta: 30 }] }] };
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 2, choices: [1] }], products: [withSize], zone: null, now });
    expect(r).toMatchObject({ ok: true, subtotal: 196, total: 196 });
  });

  it("keeps a customer's logo and special request only on Custom Tray orders", () => {
    const line = { productId: "p1", quantity: 1, choices: [], custom: true, logoPath: "customer-logos/x.png", note: " Gold ribbon " };
    const plain = computeOrderTotals({ lines: [line], products: [box], zone, now });
    expect(plain).toMatchObject({ ok: true, items: [{ logo_path: "", custom_note: "" }] });
    const tray = computeOrderTotals({ lines: [line], products: [{ ...box, allows_logo: true, custom_price: 90 }], zone, now });
    expect(tray).toMatchObject({ ok: true, items: [{ logo_path: "customer-logos/x.png", custom_note: "Gold ribbon", unit_price: 90 }], total: 110 });
  });

  it("refuses a Custom Tray order without the customer's logo", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [], custom: true }], products: [{ ...box, allows_logo: true, custom_price: 68 }], zone, now });
    expect(r).toEqual({ ok: false, error: "LOGO_REQUIRED", productId: "p1" });
  });

  it("keeps Custom Tray unavailable until the admin sets its price", () => {
    const line = { productId: "p1", quantity: 1, choices: [], custom: true, logoPath: "customer-logos/x.png" };
    const r = computeOrderTotals({ lines: [line], products: [{ ...box, allows_logo: true, custom_price: null }], zone, now });
    expect(r).toEqual({ ok: false, error: "CUSTOM_UNAVAILABLE", productId: "p1" });
  });

  it("charges the Regular Tray price for a regular order and the Custom Tray price for a custom one", () => {
    const tray = { ...box, price: 255, custom_price: 255, allows_logo: true };
    const regular = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [] }], products: [tray], zone: null, now });
    const custom = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [], custom: true, logoPath: "customer-logos/x.png" }], products: [tray], zone: null, now });
    expect(regular).toMatchObject({ ok: true, total: 255 });
    expect(custom).toMatchObject({ ok: true, total: 255 });
    const dearer = computeOrderTotals({ lines: [{ productId: "p1", quantity: 2, choices: [], custom: true, logoPath: "customer-logos/x.png" }], products: [{ ...tray, custom_price: 300 }], zone: null, now });
    expect(dearer).toMatchObject({ ok: true, total: 600 });
  });

  it("lets a tray be ordered as a Regular Tray with no logo", () => {
    const tray = { ...box, allows_logo: true, custom_price: 90 };
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [] }], products: [tray], zone, now });
    expect(r).toMatchObject({ ok: true, items: [{ logo_path: "", custom_note: "" }], total: 88 });
    const stray = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [], logoPath: "customer-logos/x.png", note: "x" }], products: [tray], zone, now });
    expect(stray).toMatchObject({ ok: true, items: [{ logo_path: "", custom_note: "" }] });
  });

  it("never asks a regular product for a logo, even when marked custom", () => {
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 1, choices: [], custom: true }], products: [box], zone, now });
    expect(r).toMatchObject({ ok: true, items: [{ logo_path: "" }] });
  });
});

describe("checkout required fields", () => {
  const order = {
    lines: [{ productId: "00000000-0000-4000-8000-000000000001", quantity: 1, choices: [] }], zoneId: null, code: null,
    name: "Hassan Mohamed", phone: "+971 50 123 4567", email: null, area: "Al Barsha", villa: "12",
    locationUrl: "https://maps.app.goo.gl/abc", address: "", notes: "", paymentMethod: "bank_transfer", language: "en",
  };
  it("accepts an order with every required field", () => {
    expect(orderSchema.safeParse(order).success).toBe(true);
  });
  it.each(["name", "phone", "area", "villa", "locationUrl"])("refuses an order with an empty %s", (field) => {
    const r = orderSchema.safeParse({ ...order, [field]: "  " });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0])).toEqual([field]);
  });
});

describe("UAE phone numbers", () => {
  it.each([
    ["0508060788", "+971508060788"],
    ["+971508060788", "+971508060788"],
    ["+971 50 806 0788", "+971508060788"],
    ["00971508060788", "+971508060788"],
    ["971508060788", "+971508060788"],
    ["050-806-0788", "+971508060788"],
    ["+9710508060788", "+971508060788"],
    ["٠٥٠٨٠٦٠٧٨٨", "+971508060788"],
    ["04 123 4567", "+97141234567"],
  ])("accepts %s", (typed, stored) => {
    expect(normalizeUaePhone(typed)).toBe(stored);
  });
  it.each(["", "05080607", "05080607889", "+44 7700 900123", "1508060788", "phone", "+971108060788"])("refuses %s", (typed) => {
    expect(normalizeUaePhone(typed)).toBeNull();
  });
});

describe("delivery and payment", () => {
  it("adds the flat 50 AED delivery fee to the order total", () => {
    const flat: PricingZone = { id: "z2", name_en: "Abu Dhabi", name_ar: "أبوظبي", fee: 50, free_over: null };
    const r = computeOrderTotals({ lines: [{ productId: "p1", quantity: 2, choices: [] }], products: [box], zone: flat, now });
    expect(r).toMatchObject({ ok: true, subtotal: 136, deliveryFee: 50, total: 186 });
  });
  it("accepts bank transfer only", () => {
    const order = {
      lines: [{ productId: "00000000-0000-4000-8000-000000000001", quantity: 1, choices: [] }], zoneId: null, code: null,
      name: "Hassan Mohamed", phone: "0508060788", email: null, area: "Al Barsha", villa: "12",
      locationUrl: "https://maps.app.goo.gl/abc", address: "", notes: "", language: "en",
    };
    expect(orderSchema.safeParse({ ...order, paymentMethod: "bank_transfer" }).success).toBe(true);
    expect(orderSchema.safeParse({ ...order, paymentMethod: "cod" }).success).toBe(false);
    expect(orderSchema.safeParse({ ...order, paymentMethod: "pending" }).success).toBe(false);
  });
  it("shows placeholders, never made-up bank details, until the owner fills them in", () => {
    expect(bankTransferText(DEFAULT_SETTINGS.payment, "en").details).toContain("to be added");
    expect(bankTransferText({ ...DEFAULT_SETTINGS.payment, bank_details_en: "IBAN AE00" }, "ar").details).toBe("IBAN AE00");
  });
});

describe("admin names", () => {
  it("uses the one filled language for both", () => {
    expect(fillNames("", " صينية ")).toEqual({ name_en: "صينية", name_ar: "صينية" });
    expect(fillNames("Tray", "")).toEqual({ name_en: "Tray", name_ar: "Tray" });
    expect(fillNames("Tray", "صينية")).toEqual({ name_en: "Tray", name_ar: "صينية" });
  });
  it("needs at least one name", () => {
    expect(fillNames(" ", "")).toBeNull();
  });
});
