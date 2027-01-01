import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { PRODUCTION_URL, canContinue, isShopAccountProblem, paymentStatusFromZiina, ziinaErrorCode, returnBase, returnUrls, toMinorUnits, verifyZiinaSignature } from "@/lib/ziina";
import { CHECKOUT_PAYMENT_METHODS, orderSchema } from "@/lib/checkout-schema";

describe("Ziina amounts", () => {
  it("converts AED to fils", () => {
    expect(toMinorUnits(118)).toBe(11800);
    expect(toMinorUnits(68.5)).toBe(6850);
    expect(toMinorUnits(0.1 + 0.2)).toBe(30);
    expect(toMinorUnits(289.99)).toBe(28999);
  });
  it("refuses amounts that are not a whole number of fils, zero or negative", () => {
    expect(() => toMinorUnits(10.005)).toThrow();
    expect(() => toMinorUnits(0)).toThrow();
    expect(() => toMinorUnits(-5)).toThrow();
    expect(() => toMinorUnits(Number.NaN)).toThrow();
  });
});

describe("Ziina payment status", () => {
  it("counts only completed as paid", () => {
    expect(paymentStatusFromZiina("completed")).toBe("paid");
    expect(paymentStatusFromZiina("pending")).toBe("pending");
    expect(paymentStatusFromZiina("requires_payment_instrument")).toBe("pending");
    expect(paymentStatusFromZiina("requires_user_action")).toBe("pending");
    expect(paymentStatusFromZiina("failed")).toBe("failed");
    expect(paymentStatusFromZiina("canceled")).toBe("cancelled");
  });
  it("reuses the payment page only while Ziina can still take the payment", () => {
    expect(canContinue("requires_payment_instrument")).toBe(true);
    expect(canContinue("requires_user_action")).toBe(true);
    expect(canContinue("pending")).toBe(false);
    expect(canContinue("completed")).toBe(false);
  });
});

describe("Ziina refusals", () => {
  it("tells apart an inactive shop account, which retrying cannot fix, from a passing failure", () => {
    const refusal = '{"code":"RECIPIENT_NOT_ACTIVE_WALLET","message":"A user you are attempting to transfer to is inactive."}';
    expect(isShopAccountProblem(ziinaErrorCode(refusal))).toBe(true);
    expect(isShopAccountProblem("TIMEOUT")).toBe(false);
    expect(isShopAccountProblem(ziinaErrorCode("Bad gateway"))).toBe(false);
  });
});

describe("Ziina webhook signature", () => {
  const secret = "test-secret";
  const body = '{"event":"payment_intent.status.updated","data":{"id":"abc","status":"completed"}}';
  const good = createHmac("sha256", secret).update(body).digest("hex");
  it("accepts the hex HMAC-SHA256 of the exact body", async () => {
    expect(await verifyZiinaSignature(body, good, secret)).toBe(true);
    expect(await verifyZiinaSignature(body, good.toUpperCase(), secret)).toBe(true);
  });
  it("rejects a changed body, a wrong secret and a missing signature", async () => {
    expect(await verifyZiinaSignature(body.replace("completed", "failed"), good, secret)).toBe(false);
    expect(await verifyZiinaSignature(body, good, "other-secret")).toBe(false);
    expect(await verifyZiinaSignature(body, null, secret)).toBe(false);
    expect(await verifyZiinaSignature(body, "", secret)).toBe(false);
    expect(await verifyZiinaSignature(body, good, "")).toBe(false);
  });
});

describe("Ziina return addresses", () => {
  it("returns to our own sites and to the live site for anything else", () => {
    expect(returnBase("https://jachocolicious.com")).toBe("https://jachocolicious.com");
    expect(returnBase("https://jachoco.lovable.app")).toBe("https://jachoco.lovable.app");
    expect(returnBase("https://jachoco.hm-weeebsites.workers.dev")).toBe("https://jachoco.hm-weeebsites.workers.dev");
    expect(returnBase("https://someone-else.workers.dev")).toBe(PRODUCTION_URL);
    expect(returnBase("https://evil.example")).toBe(PRODUCTION_URL);
    expect(returnBase("http://localhost:8080")).toBe(PRODUCTION_URL);
    expect(returnBase(null)).toBe(PRODUCTION_URL);
  });
  it("builds success, cancel and failure addresses on the order page", () => {
    expect(returnUrls(PRODUCTION_URL, "t")).toEqual({
      success_url: "https://jachocolicious.com/order/t?pay=success",
      cancel_url: "https://jachocolicious.com/order/t?pay=cancelled",
      failure_url: "https://jachocolicious.com/order/t?pay=failed",
    });
  });
});

describe("checkout payment method", () => {
  const order = {
    lines: [{ productId: "11111111-1111-4111-8111-111111111111", quantity: 1, choices: [] }], zoneId: null, code: null,
    name: "Test Customer", phone: "0508060788", email: null, area: "Jumeirah", villa: "12",
    locationUrl: "https://maps.app.goo.gl/abc", address: "", notes: "", language: "en",
  };
  it("offers card payment only at checkout", () => {
    expect(CHECKOUT_PAYMENT_METHODS).toEqual(["online"]);
  });
  it("understands card payment and bank transfer only", () => {
    expect(orderSchema.safeParse({ ...order, paymentMethod: "online" }).success).toBe(true);
    expect(orderSchema.safeParse({ ...order, paymentMethod: "bank_transfer" }).success).toBe(true);
    expect(orderSchema.safeParse({ ...order, paymentMethod: "cod" }).success).toBe(false);
  });
});
