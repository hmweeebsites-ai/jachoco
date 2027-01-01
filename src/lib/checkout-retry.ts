/** Decides whether a new checkout is a retry of an unpaid order or a separate order. Used by the server. */

export type RetryItem = { product_id: string | null; options_en: string; quantity: number; logo_path: string | null; custom_note: string };
export type PreviousOrder = {
  status: string;
  payment_status: string;
  payment_method: string;
  customer_phone: string;
  area: string;
  villa_number: string;
  paid_at: string | null;
  items: RetryItem[];
};
export type NextOrder = { phone: string; area: string; villa: string; items: RetryItem[] };
/** The card payment of the earlier order, as Ziina reports it now. */
export type PaymentNow = "none" | "open" | "paid" | "processing";
/** reuse: update the unpaid order. show: send the customer to it untouched. new: a separate order. */
export type RetryDecision = "reuse" | "show" | "new";

const PAID_IS_RECENT_MS = 2 * 60 * 60 * 1000;

export function sameItems(a: RetryItem[], b: RetryItem[]): boolean {
  const key = (items: RetryItem[]) => items.map((i) => [i.product_id, i.options_en, i.quantity, i.logo_path ?? "", i.custom_note].join("|")).sort().join("\n");
  return key(a) === key(b);
}

const plain = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

/** Only called for an order this same browser made; its private key is what links the two. */
export function retryDecision(prev: PreviousOrder, next: NextOrder, payment: PaymentNow, now: Date): RetryDecision {
  if (prev.status === "cancelled" || prev.payment_method !== "online" || prev.customer_phone !== next.phone) return "new";
  const items = sameItems(prev.items, next.items);
  if (payment === "paid" || prev.payment_status === "paid") {
    // Paid, but this browser never saw the confirmation: show it instead of charging for the same things again.
    const recent = !prev.paid_at || now.getTime() - new Date(prev.paid_at).getTime() < PAID_IS_RECENT_MS;
    return items && recent ? "show" : "new";
  }
  if (prev.status !== "new" || prev.payment_status !== "unpaid") return "new";
  // Different things going to a different address is a separate order, and the earlier one is kept.
  const address = plain(prev.area) === plain(next.area) && plain(prev.villa_number) === plain(next.villa);
  if (!items && !address) return "new";
  return payment === "processing" ? "show" : "reuse";
}
