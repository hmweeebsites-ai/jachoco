// What the shop pages show for a price. What an order actually costs is decided by the database (price_order),
// which never takes a price from the browser; keep unitPrice in step with it.

export type OptionChoice = { label_en: string; label_ar: string; price_delta: number };
export type OptionGroup = { name_en: string; name_ar: string; choices: OptionChoice[] };

export type PricingProduct = {
  id: string;
  name_en: string;
  name_ar: string;
  price: number;
  stock: number;
  is_active: boolean;
  options: OptionGroup[];
  images: string[];
  /** Tray product: the customer may order it as a Custom Tray with their logo and special requests. */
  allows_logo?: boolean | undefined;
  /** What the tray costs as a Custom Tray. Empty means Custom Tray cannot be ordered yet. */
  custom_price?: number | null | undefined;
};
export type CartLine = {
  productId: string;
  quantity: number;
  choices: number[];
  /** True when the customer chose the Custom Tray order type (tray products only). */
  custom?: boolean | undefined;
  /** Where the customer's uploaded logo is stored (Custom Tray orders only). */
  logoPath?: string | null | undefined;
  /** The uploaded file's own name, shown back to the customer. Never sent with the order. */
  logoName?: string | null | undefined;
  /** Special requests for this product (custom tray products only). */
  note?: string | undefined;
};

export type PricedItem = {
  product_id: string;
  name_en: string;
  name_ar: string;
  options_en: string;
  options_ar: string;
  image_url: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  logo_path: string;
  custom_note: string;
};

export type DiscountProblem = "NOT_FOUND" | "INACTIVE" | "NOT_STARTED" | "EXPIRED" | "USED_UP" | "MIN_ORDER";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** A Custom Tray is charged the admin's Custom Tray price; nothing is ever added on top automatically. */
export function unitPrice(product: Pick<PricingProduct, "price" | "options" | "custom_price">, choices: number[], custom = false): number {
  let price = custom && typeof product.custom_price === "number" ? product.custom_price : product.price;
  product.options.forEach((group, i) => {
    const choice = group.choices[choices[i] ?? 0];
    if (choice) price += choice.price_delta;
  });
  return round2(Math.max(price, 0));
}
