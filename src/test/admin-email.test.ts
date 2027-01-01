import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminEmailRecipient, resolveNotificationSettings } from "@/lib/notify";

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[] }));
const notifyOwner = vi.hoisted(() => vi.fn(async () => ({ sent: true })));

vi.mock("@lovable.dev/email-js", () => ({ notifyOwner }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: db.rows, error: null }),
    from: () => ({ update: (patch: Record<string, unknown>) => ({ eq: async () => { db.updates.push(patch); return { error: null }; } }) }),
  },
}));

describe("store alert email", () => {
  beforeEach(() => { db.updates.length = 0; });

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

  it("never goes to the Lovable project owner", async () => {
    const { dispatchNotifications } = await import("@/lib/notify.server");
    db.rows = ["new_order", "paid", "cancelled"].map((kind, i) => ({ id: `d${i}`, kind, channel: "email_admin", audience: "admin", payload: { order_number: "JA-1001" }, lang: "en", attempts: 1 }));
    await dispatchNotifications();
    expect(notifyOwner).not.toHaveBeenCalled();
    expect(db.updates.map((u) => u["status"])).toEqual(["skipped", "skipped", "skipped"]);
  });
});
