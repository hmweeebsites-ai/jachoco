import { describe, expect, it } from "vitest";
import { retryDecision, type NextOrder, type PreviousOrder } from "@/lib/checkout-retry";

const now = new Date("2027-01-01T12:00:00Z");
const tray = { product_id: "p1", options_en: "Custom Tray", quantity: 1, logo_path: "customer-logos/x.png", custom_note: "Gold ribbon" };
const previous: PreviousOrder = { status: "new", payment_status: "unpaid", payment_method: "online", customer_phone: "+971508060788", area: "Al Nahda", villa_number: "12", paid_at: null, items: [tray] };
const again: NextOrder = { phone: "+971508060788", area: "al nahda ", villa: "12", items: [tray] };
const other = { ...tray, product_id: "p2" };

describe("ordering again before paying", () => {
  it("updates the same order, also with a changed quantity or a corrected address", () => {
    expect(retryDecision(previous, again, "open", now)).toBe("reuse");
    expect(retryDecision(previous, again, "none", now)).toBe("reuse");
    expect(retryDecision(previous, { ...again, items: [{ ...tray, quantity: 2 }] }, "open", now)).toBe("reuse");
    expect(retryDecision(previous, { ...again, villa: "21" }, "open", now)).toBe("reuse");
  });

  it("keeps a genuinely separate order separate", () => {
    expect(retryDecision(previous, { ...again, area: "Mirdif", items: [other] }, "open", now)).toBe("new");
    expect(retryDecision(previous, { ...again, phone: "+971501111111" }, "open", now)).toBe("new");
    expect(retryDecision({ ...previous, status: "confirmed" }, again, "none", now)).toBe("new");
    expect(retryDecision({ ...previous, status: "cancelled" }, again, "none", now)).toBe("new");
  });

  it("never changes or repeats an order whose payment is under way or just made", () => {
    expect(retryDecision(previous, again, "processing", now)).toBe("show");
    expect(retryDecision(previous, again, "paid", now)).toBe("show");
    expect(retryDecision({ ...previous, payment_status: "paid", paid_at: "2027-01-01T11:55:00Z" }, again, "none", now)).toBe("show");
  });

  it("allows buying the same things again later", () => {
    expect(retryDecision({ ...previous, payment_status: "paid", paid_at: "2026-12-30T12:00:00Z" }, again, "none", now)).toBe("new");
    expect(retryDecision({ ...previous, payment_status: "paid", paid_at: "2027-01-01T11:55:00Z" }, { ...again, items: [other] }, "none", now)).toBe("new");
  });
});
