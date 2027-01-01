import { z } from "zod";

/** Where an uploaded customer logo lives. Only the upload step creates these names. */
export const LOGO_PATH = /^customer-logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|pdf)$/;
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Reads a UAE phone number written locally (0508060788, 04 123 4567) or internationally
 * (+971508060788, 00971…, 971…) and returns it as +971XXXXXXXXX, or null when it is not one.
 */
export function normalizeUaePhone(input: string): string | null {
  const raw = input
    .trim()
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  if (!/^\+?[0-9][0-9\s\-()]*$/.test(raw)) return null;
  let d = raw.replace(/\D/g, "");
  let national = false;
  if (raw.startsWith("+")) {
    if (!d.startsWith("971")) return null;
    d = d.slice(3);
  } else if (d.startsWith("00971")) d = d.slice(5);
  else if (d.startsWith("971") && d.length >= 11) d = d.slice(3);
  else national = true;
  if (d.startsWith("0")) d = d.slice(1);
  else if (national && !/^5\d{8}$/.test(d)) return null;
  // Mobile numbers are 5X XXX XXXX; landlines are one area digit and seven more.
  return /^5\d{8}$/.test(d) || /^[234679]\d{7}$/.test(d) ? `+971${d}` : null;
}

/** Every way of paying the shop understands. */
export const PAYMENT_METHODS = ["bank_transfer", "online"] as const;
export type CheckoutPaymentMethod = (typeof PAYMENT_METHODS)[number];
/** The ones customers can choose at checkout right now: card payment through Ziina only. */
export const CHECKOUT_PAYMENT_METHODS: readonly CheckoutPaymentMethod[] = ["online"];

export const lineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  choices: z.array(z.number().int().min(0).max(50)).max(10),
  custom: z.boolean().optional(),
  logoPath: z.string().regex(LOGO_PATH).nullable().optional(),
  note: z.string().trim().max(500).optional(),
});
export const checkoutSchema = z.object({
  lines: z.array(lineSchema).min(1).max(50),
  zoneId: z.string().uuid().nullable(),
  code: z.string().trim().max(40).nullable(),
});
export const orderSchema = checkoutSchema.extend({
  name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .max(30)
    .transform((value, ctx) => {
      const phone = normalizeUaePhone(value);
      if (phone) return phone;
      ctx.addIssue({ code: "custom", message: "Not a UAE phone number" });
      return z.NEVER;
    }),
  email: z.string().trim().email().max(255).nullable(),
  area: z.string().trim().min(2).max(120),
  villa: z.string().trim().min(1).max(40),
  locationUrl: z.string().trim().max(500).regex(/^https?:\/\/[^\s<>"']+$/i),
  address: z.string().trim().max(500),
  notes: z.string().trim().max(500),
  paymentMethod: z.enum(PAYMENT_METHODS),
  /** Kept by the customer's browser until the order is paid, so a retry updates the same order. */
  checkoutKey: z.string().uuid().optional(),
  language: z.enum(["en", "ar"]),
});
