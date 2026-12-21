import { z } from "zod";

/** Where an uploaded customer logo lives. Only the upload step creates these names. */
export const LOGO_PATH = /^customer-logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|pdf)$/;
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;

export const lineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  choices: z.array(z.number().int().min(0).max(50)).max(10),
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
  phone: z.string().trim().regex(/^\+?[0-9][0-9\s-]{6,18}$/),
  email: z.string().trim().email().max(255).nullable(),
  area: z.string().trim().min(2).max(120),
  villa: z.string().trim().min(1).max(40),
  locationUrl: z.string().trim().max(500).refine((v) => v === "" || /^https?:\/\/[^\s<>"']+$/i.test(v)),
  address: z.string().trim().max(500),
  notes: z.string().trim().max(500),
  paymentMethod: z.enum(["pending", "cod", "bank_transfer"]),
  language: z.enum(["en", "ar"]),
});
