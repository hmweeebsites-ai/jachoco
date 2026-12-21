import { z } from "zod";

export const lineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  choices: z.array(z.number().int().min(0).max(50)).max(10),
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
  address: z.string().trim().min(5).max(500),
  notes: z.string().trim().max(500),
  paymentMethod: z.enum(["pending", "cod", "bank_transfer"]),
  language: z.enum(["en", "ar"]),
});
