import { describe, expect, it } from "vitest";
import { adminText, customerText, isPushEndpoint, resolveNotificationSettings, retryDelayMinutes } from "@/lib/notify";

describe("notification retries", () => {
  it("waits longer after each failure and gives up after the sixth attempt", () => {
    expect([1, 2, 3, 4, 5].map(retryDelayMinutes)).toEqual([1, 5, 30, 120, 360]);
    expect(retryDelayMinutes(6)).toBeNull();
  });
});

describe("push addresses", () => {
  it("accepts only the browsers' own push services", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isPushEndpoint("https://example.com/hook")).toBe(false);
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.test/x")).toBe(false);
  });
});

describe("notification content", () => {
  it("shows the order number, customer and total to the admin in both languages", () => {
    const d = { order_number: "JA-1001", customer_name: "Mariam", total: 118, status: "new" };
    expect(adminText("new_order", d, "en")).toEqual({ title: "New order JA-1001", body: "Mariam · AED 118" });
    expect(adminText("new_order", d, "ar").title).toBe("طلب جديد JA-1001");
  });
  it("tells the customer each status in their language", () => {
    for (const status of ["confirmed", "preparing", "out_for_delivery", "delivered"]) {
      const en = customerText("status_change", { order_number: "JA-1001", status }, "en").body;
      const ar = customerText("status_change", { order_number: "JA-1001", status }, "ar").body;
      expect(en).not.toBe(ar);
      expect(ar).toMatch(/[\u0600-\u06ff]/);
    }
    expect(customerText("cancelled", { status: "cancelled" }, "en").body).toBe("Your order has been cancelled.");
  });
});

describe("notification settings", () => {
  it("keeps customer email off until the owner switches it on, and WhatsApp off, whatever is missing from saved data", () => {
    const s = resolveNotificationSettings({ admin: { push: { enabled: false } }, sound: { volume: 7 } });
    expect(s.admin.push.enabled).toBe(false);
    expect(s.admin.in_app.events.new_order).toBe(true);
    expect(s.customer.email.enabled).toBe(false);
    expect(s.customer.whatsapp.enabled).toBe(false);
    expect(s.sound.volume).toBe(1);
  });
});
