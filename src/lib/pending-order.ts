/** The unpaid order this browser last made, so that ordering again updates it instead of making a second one. */
const STORAGE_KEY = "ja_pending_order_v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PendingOrder = { key: string; token?: string; orderNumber?: string };

export function readPending(): PendingOrder | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<PendingOrder> | null;
    if (!raw || typeof raw.key !== "string" || !UUID.test(raw.key)) return null;
    return {
      key: raw.key,
      ...(typeof raw.token === "string" && UUID.test(raw.token) ? { token: raw.token } : {}),
      ...(typeof raw.orderNumber === "string" ? { orderNumber: raw.orderNumber.slice(0, 30) } : {}),
    };
  } catch {
    return null;
  }
}

export function savePending(pending: PendingOrder) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Without storage the order still works; only the retry link is lost.
  }
}

/** Called once the order is paid or cancelled: the next checkout is a new order. */
export function forgetPending(token: string) {
  try {
    if (readPending()?.token === token) localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing to remove
  }
}
