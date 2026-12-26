import { describe, expect, it, vi } from "vitest";
import { adminAlertPath, adminPushText, isOwnerDevice, orderIdFromPath } from "@/lib/notify";
import worker from "../../public/push-sw.js?raw";

const ORDER = "7e6d2d38-2288-465e-8ad5-27c326fa1d80";

describe("new order phone alert", () => {
  it("shows the shop, New Order!, the number, the total and a short invitation, without the customer's name", () => {
    const d = { order_number: "JA-1006", total: 118, customer_name: "Mariam" };
    expect(adminPushText("new_order", d, "en")).toEqual({ title: "JA Chocolicious", body: "New Order!\nJA-1006 · AED 118\nTap to view the order." });
    expect(adminPushText("new_order", d, "ar")).toEqual({ title: "JA Chocolicious", body: "طلب جديد!\nJA-1006 · 118 د.إ\nاضغط لعرض الطلب." });
  });

  it("goes only to a device of someone who is still an owner", () => {
    const admins = new Set(["owner"]);
    expect(isOwnerDevice({ audience: "admin", user_id: "owner" }, admins)).toBe(true);
    expect(isOwnerDevice({ audience: "admin", user_id: "removed" }, admins)).toBe(false);
    expect(isOwnerDevice({ audience: "order", user_id: null }, admins)).toBe(false);
  });

  it("opens that order, also after signing in first, and never an outside address", () => {
    expect(adminAlertPath(ORDER)).toBe(`/admin/orders/${ORDER}`);
    expect(orderIdFromPath(`/admin/orders/${ORDER}`)).toBe(ORDER);
    expect(orderIdFromPath("https://example.com/admin/orders/x")).toBeNull();
    expect(orderIdFromPath("//example.com")).toBeNull();
  });
});

type Handler = (event: unknown) => void;

function loadWorker(windows: { url: string; focus: () => Promise<unknown>; navigate: (url: string) => Promise<unknown> }[]) {
  const handlers: Record<string, Handler> = {};
  const self = {
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler; },
    skipWaiting: vi.fn(),
    location: { origin: "https://shop.test" },
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => undefined) },
  };
  new Function("self", worker)(self);
  const fire = async (name: string, event: Record<string, unknown>) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[name]?.({ ...event, waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
  };
  const tap = () => fire("notificationclick", { notification: { close: vi.fn(), data: { url: `/admin/orders/${ORDER}` } } });
  return { self, fire, tap };
}

describe("push worker", () => {
  const url = `https://shop.test/admin/orders/${ORDER}`;

  it("shows what the server sent", async () => {
    const { self, fire } = loadWorker([]);
    await fire("push", { data: { json: () => ({ title: "JA Chocolicious", body: "New Order!", url: "/admin", tag: "order:1:new" }) } });
    expect(self.registration.showNotification).toHaveBeenCalledWith("JA Chocolicious", expect.objectContaining({ body: "New Order!", tag: "order:1:new" }));
  });

  it("opens the order when the website is closed, without taking over a customer's shop tab", async () => {
    const shop = { url: "https://shop.test/shop", focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) };
    const { self, tap } = loadWorker([shop]);
    await tap();
    expect(shop.navigate).not.toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith(url);
  });

  it("moves an open dashboard to the order, and opens a window if it cannot be moved", async () => {
    const moved = { focus: vi.fn(async () => undefined) };
    const dashboard = { url: "https://shop.test/admin", focus: vi.fn(async () => undefined), navigate: vi.fn(async () => moved) };
    const first = loadWorker([dashboard]);
    await first.tap();
    expect(dashboard.navigate).toHaveBeenCalledWith(url);
    expect(moved.focus).toHaveBeenCalled();
    const stuck = loadWorker([{ ...dashboard, navigate: vi.fn(async () => { throw new TypeError("not controlled"); }) }]);
    await stuck.tap();
    expect(stuck.self.clients.openWindow).toHaveBeenCalledWith(url);
  });
});
