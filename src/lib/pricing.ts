// Order pricing rules. The server uses this to decide what an order costs; the browser never sends prices.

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
export type PricingZone = { id: string; name_en: string; name_ar: string; fee: number; free_over: number | null };
export type PricingDiscount = {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  value: number;
  min_order: number;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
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

export type OrderTotals =
  | {
      ok: true;
      items: PricedItem[];
      subtotal: number;
      discountAmount: number;
      discountProblem: DiscountProblem | null;
      deliveryFee: number;
      total: number;
    }
  | { ok: false; error: "EMPTY" | "UNAVAILABLE" | "OUT_OF_STOCK" | "LOGO_REQUIRED" | "CUSTOM_UNAVAILABLE"; productId?: string };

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

export function discountProblem(discount: PricingDiscount | null, subtotal: number, now: Date): DiscountProblem | null {
  if (!discount) return "NOT_FOUND";
  if (!discount.is_active) return "INACTIVE";
  if (discount.starts_at && new Date(discount.starts_at) > now) return "NOT_STARTED";
  if (discount.ends_at && new Date(discount.ends_at) < now) return "EXPIRED";
  if (discount.max_uses !== null && discount.used_count >= discount.max_uses) return "USED_UP";
  if (subtotal < discount.min_order) return "MIN_ORDER";
  return null;
}

export function computeOrderTotals(input: {
  lines: CartLine[];
  products: PricingProduct[];
  zone: PricingZone | null;
  /** undefined: no code entered. null: a code was entered but does not exist. */
  discount?: PricingDiscount | null;
  now: Date;
}): OrderTotals {
  if (input.lines.length === 0) return { ok: false, error: "EMPTY" };
  const byId = new Map(input.products.map((p) => [p.id, p]));
  const wanted = new Map<string, number>();
  const items: PricedItem[] = [];

  for (const line of input.lines) {
    const product = byId.get(line.productId);
    if (!product || !product.is_active) return { ok: false, error: "UNAVAILABLE", productId: line.productId };
    const total = (wanted.get(product.id) ?? 0) + line.quantity;
    wanted.set(product.id, total);
    if (total > product.stock) return { ok: false, error: "OUT_OF_STOCK", productId: product.id };
    // Only a tray ordered as a Custom Tray carries a logo, and it cannot be ordered without one.
    const custom = product.allows_logo === true && line.custom === true;
    if (custom && typeof product.custom_price !== "number") return { ok: false, error: "CUSTOM_UNAVAILABLE", productId: product.id };
    if (custom && !line.logoPath) return { ok: false, error: "LOGO_REQUIRED", productId: product.id };

    const chosen = product.options.map((group, i) => ({ group, choice: group.choices[line.choices[i] ?? 0] }));
    const unit = unitPrice(product, line.choices, custom);
    const kind = product.allows_logo ? (custom ? { en: "Custom Tray", ar: "صينية مخصصة" } : { en: "Regular Tray", ar: "صينية عادية" }) : null;
    items.push({
      product_id: product.id,
      name_en: product.name_en,
      name_ar: product.name_ar,
      options_en: [...(kind ? [kind.en] : []), ...chosen.filter((c) => c.choice).map((c) => `${c.group.name_en}: ${c.choice?.label_en ?? ""}`)].join(", "),
      options_ar: [...(kind ? [kind.ar] : []), ...chosen.filter((c) => c.choice).map((c) => `${c.group.name_ar}: ${c.choice?.label_ar ?? ""}`)].join("، "),
      image_url: product.images[0] ?? "",
      unit_price: unit,
      quantity: line.quantity,
      line_total: round2(unit * line.quantity),
      // A logo or request is kept only for Custom Tray orders; regular products and regular trays never carry one.
      logo_path: custom ? (line.logoPath ?? "") : "",
      custom_note: custom ? (line.note ?? "").trim() : "",
    });
  }

  const subtotal = round2(items.reduce((sum, item) => sum + item.line_total, 0));

  let discountAmount = 0;
  let problem: DiscountProblem | null = null;
  if (input.discount !== undefined) {
    problem = discountProblem(input.discount, subtotal, input.now);
    if (!problem && input.discount) {
      discountAmount =
        input.discount.kind === "percent"
          ? round2((subtotal * Math.min(input.discount.value, 100)) / 100)
          : Math.min(input.discount.value, subtotal);
    }
  }

  const afterDiscount = round2(subtotal - discountAmount);
  const zone = input.zone;
  const deliveryFee = !zone ? 0 : zone.free_over !== null && afterDiscount >= zone.free_over ? 0 : zone.fee;

  return {
    ok: true,
    items,
    subtotal,
    discountAmount,
    discountProblem: problem,
    deliveryFee,
    total: round2(afterDiscount + deliveryFee),
  };
}
