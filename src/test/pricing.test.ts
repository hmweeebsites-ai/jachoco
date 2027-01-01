import { describe, expect, it } from "vitest";
import { fillNames } from "@/lib/format";
import { normalizeUaePhone, orderSchema } from "@/lib/checkout-schema";
import { DEFAULT_SETTINGS, bankTransferText } from "@/lib/settings";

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
