import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminEmailRecipient, resolveNotificationSettings } from "@/lib/notify";

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  settings: {} as Record<string, unknown>,
  orders: [] as { id: string; customer_email: string }[],
}));
const send = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ sent: true })));
const notifyOwner = vi.hoisted(() => vi.fn());

vi.mock("@lovable.dev/email-js", () => ({ notifyOwner, EmailAPIError: class extends Error {} }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: send }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: db.rows, error: null }),
    from: (table: string) => ({
      update: (patch: Record<string, unknown>) => ({ eq: async () => { db.updates.push(patch); return { error: null }; } }),
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: table === "notification_settings" ? { data: db.settings } : null, error: null }) }),
        in: async () => ({ data: db.orders, error: null }),
      }),
    }),
  },
}));

const row = (id: string, channel: string, kind: string) => ({ id, kind, channel, audience: channel === "email_admin" ? "admin" : "customer", order_id: "o1", payload: { order_number: "JA-1001", total: 118, token: "t" }, lang: "en", attempts: 1 });
const recipients = () => send.mock.calls.map((call) => [call[0], call[1]]);

describe("store alert email", () => {
  beforeEach(() => {
    db.updates.length = 0;
    db.settings = { email_to: "shop@example.com" };
    db.orders = [{ id: "o1", customer_email: "customer@example.com" }];
    send.mockClear();
  });

  it("is the address the owner saved, the shop address until they change it, and none once cleared", () => {
    expect(resolveNotificationSettings({}).email_to).toBe("ja.chocolicious@icloud.com");
    expect(resolveNotificationSettings({ email_to: "shop@example.com" }).email_to).toBe("shop@example.com");
    expect(resolveNotificationSettings({ email_to: "" }).email_to).toBe("");
  });

  it("accepts exactly one email address", () => {
    expect(adminEmailRecipient(" shop@example.com ")).toBe("shop@example.com");
    expect(adminEmailRecipient("a@example.com, b@example.com")).toBeNull();
    expect(adminEmailRecipient("not-an-email")).toBeNull();
    expect(adminEmailRecipient("")).toBeNull();
  });

  it("goes to the shop's address for new order, payment and cancellation, never to the Lovable project owner", async () => {
    const { dispatchNotifications } = await import("@/lib/notify.server");
    db.rows = ["new_order", "paid", "cancelled"].map((kind, i) => row(`d${i}`, "email_admin", kind));
    await dispatchNotifications();
    expect(recipients()).toEqual([["store-alert", "shop@example.com"], ["store-alert", "shop@example.com"], ["store-alert", "shop@example.com"]]);
    expect(notifyOwner).not.toHaveBeenCalled();
  });

  it("keeps customer emails on the customer's own address, apart from the shop's alerts", async () => {
    const { dispatchNotifications } = await import("@/lib/notify.server");
    db.rows = [row("d1", "email_admin", "new_order"), row("d2", "email_customer", "new_order")];
    await dispatchNotifications();
    expect(recipients()).toEqual([["store-alert", "shop@example.com"], ["order-update", "customer@example.com"]]);
  });

  it("sends no alert once the owner clears the address", async () => {
    const { dispatchNotifications } = await import("@/lib/notify.server");
    db.settings = { email_to: "" };
    db.rows = [row("d1", "email_admin", "new_order")];
    await dispatchNotifications();
    expect(send).not.toHaveBeenCalled();
    expect(db.updates.map((u) => u["status"])).toEqual(["skipped"]);
  });
});
