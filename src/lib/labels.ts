export type Bi = { en: string; ar: string };

export const ORDER_STATUSES = ["new", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const STATUS_LABEL: Record<string, Bi> = {
  new: { en: "New", ar: "جديد" },
  confirmed: { en: "Confirmed", ar: "مؤكد" },
  preparing: { en: "Preparing", ar: "قيد التحضير" },
  out_for_delivery: { en: "Out for delivery", ar: "خرج للتوصيل" },
  delivered: { en: "Delivered", ar: "تم التوصيل" },
  cancelled: { en: "Cancelled", ar: "ملغي" },
};

export const PAYMENT_STATUSES = ["unpaid", "paid", "refunded"] as const;
export const PAYMENT_STATUS_LABEL: Record<string, Bi> = {
  unpaid: { en: "Unpaid", ar: "غير مدفوع" },
  paid: { en: "Paid", ar: "مدفوع" },
  refunded: { en: "Refunded", ar: "مسترد" },
};

export const PAYMENT_METHODS = ["pending", "cod", "bank_transfer", "online"] as const;
export const PAYMENT_METHOD_LABEL: Record<string, Bi> = {
  pending: { en: "To be arranged", ar: "يُحدد لاحقًا" },
  cod: { en: "Cash on delivery", ar: "الدفع نقدًا عند الاستلام" },
  bank_transfer: { en: "Bank transfer", ar: "تحويل بنكي" },
  online: { en: "Card payment (Ziina)", ar: "دفع بالبطاقة (Ziina)" },
};

/** One card payment attempt, as the admin reads it. */
export const PAYMENT_ATTEMPT_LABEL: Record<string, Bi> = {
  creating: { en: "Pending", ar: "قيد الانتظار" },
  pending: { en: "Pending", ar: "قيد الانتظار" },
  paid: { en: "Paid", ar: "مدفوع" },
  failed: { en: "Failed", ar: "فشل" },
  cancelled: { en: "Cancelled", ar: "ملغي" },
  review: { en: "Needs checking", ar: "يحتاج مراجعة" },
};

export function bi(map: Record<string, Bi>, key: string): Bi {
  return map[key] ?? { en: key, ar: key };
}

/** Why a card payment could not be started, in words the shop owner can act on: [English, Arabic]. */
export function paymentReason(code: string): [string, string] {
  if (code === "RECIPIENT_NOT_ACTIVE_WALLET")
    return [
      "Ziina is refusing payments because your Ziina account is not active to receive money. Open the Ziina app and finish verification, or contact Ziina support.",
      "ترفض Ziina عمليات الدفع لأن حسابك لديها غير مفعّل لاستلام الأموال. افتح تطبيق Ziina وأكمل التحقق، أو تواصل مع دعم Ziina.",
    ];
  if (code === "AUTH") return ["Ziina did not accept your access key.", "لم تقبل Ziina مفتاح الوصول الخاص بك."];
  if (code === "TIMEOUT") return ["Ziina did not answer in time.", "لم تستجب Ziina في الوقت المناسب."];
  return ["Ziina could not open the payment page.", "تعذر على Ziina فتح صفحة الدفع."];
}
