import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Minus, Plus, Trash2 } from "lucide-react";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { lineKey, useCart } from "@/lib/cart";
import { unitPrice } from "@/lib/pricing";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BEAR_URL } from "@/components/store/Mascot";
import { SectionTitle, StoreLayout } from "@/components/store/StoreLayout";
import { PendingOrderNotice } from "@/components/store/PendingOrderNotice";

export const Route = createFileRoute("/cart")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeQuery),
  head: () => ({
    meta: [
      { title: "Your cart — JA Chocolicious" },
      { name: "description", content: "Review the chocolates in your JA Chocolicious cart before checkout." },
      { property: "og:title", content: "Your cart — JA Chocolicious" },
      { property: "og:description", content: "Review the chocolates in your cart before checkout." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick, lang } = useLang();
  const { lines, ready, setQuantity, remove } = useCart();
  const rows = lines.flatMap((line) => {
    const product = data.products.find((p) => p.id === line.productId);
    return product ? [{ line, product, unit: unitPrice(product, line.choices, product.allows_logo && line.custom === true) }] : [];
  });
  const subtotal = rows.reduce((sum, r) => sum + r.unit * r.line.quantity, 0);
  const tooMany = rows.some((r) => r.line.quantity > r.product.stock);

  return (
    <StoreLayout>
      <section className="mx-auto max-w-4xl px-4 py-12">
        <SectionTitle page title={tr("Your cart", "سلة التسوق")} />
        {!ready ? (
          <p className="mt-12 text-center text-muted-foreground">{tr("Loading your cart…", "جارٍ تحميل السلة…")}</p>
        ) : rows.length === 0 ? (
          <div className="mt-12 text-center">
            <img src={BEAR_URL} alt="" width={446} height={480} className="mx-auto mb-5 h-28 w-auto" />
            <p className="text-muted-foreground">{tr("Your cart is empty.", "سلتك فارغة.")}</p>
            <PendingOrderNotice />
            <Button asChild className="mt-6">
              <Link to="/shop">{tr("Browse the shop", "تصفّح المتجر")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="mt-10 divide-y divide-border border-y border-border">
              {rows.map(({ line, product, unit }) => {
                const key = lineKey(line);
                const options = product.options
                  .map((g, i) => {
                    const choice = g.choices[line.choices[i] ?? 0];
                    return choice ? `${pick(g, "name")}: ${pick(choice, "label")}` : "";
                  })
                  .filter(Boolean)
                  .join(lang === "ar" ? "، " : ", ");
                return (
                  <li key={key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center">
                    <Link to="/product/$slug" params={{ slug: product.slug }} className="h-24 w-24 shrink-0 overflow-hidden rounded-md border border-border/70 bg-card">
                      {product.images[0] && <img src={product.images[0]} alt="" className="h-full w-full object-cover" />}
                    </Link>
                    <div className="min-w-0">
                      <h2 className="truncate text-xl text-foreground">{pick(product, "name")}</h2>
                      {options && <p className="text-sm text-muted-foreground">{options}</p>}
                      {product.allows_logo && <p className="text-sm font-medium text-primary">{line.custom ? tr("Custom Tray", "صينية مخصصة") : tr("Regular Tray", "صينية عادية")}</p>}
                      {product.allows_logo && line.custom && line.logoPath && (
                        <p className="truncate text-sm text-muted-foreground">{tr("Your logo", "شعارك")}: <span dir="ltr">{line.logoName ?? tr("attached", "مرفق")}</span></p>
                      )}
                      {product.allows_logo && line.custom && product.custom_price === null && (
                        <p className="mt-1 text-sm text-destructive">{tr("Custom Tray is not available for this tray right now. Please remove it.", "خيار الصينية المخصصة غير متاح لهذه الصينية حاليًا. يرجى إزالتها.")}</p>
                      )}
                      {product.allows_logo && line.custom && !line.logoPath && (
                        <p className="mt-1 text-sm text-destructive">{tr("A Custom Tray needs your logo. Please remove it and add it again with your logo.", "الصينية المخصصة تحتاج شعارك. يرجى إزالتها وإضافتها مجددًا مع شعارك.")}</p>
                      )}
                      {product.allows_logo && line.custom && line.note && <p className="text-sm whitespace-pre-line break-words text-muted-foreground">{tr("Special requests", "طلبات خاصة")}: {line.note}</p>}
                      <p className="mt-1 text-sm text-muted-foreground">{money(unit, lang)}</p>
                      {line.quantity > product.stock && (
                        <p className="mt-1 text-sm text-destructive">
                          {product.stock <= 0 ? tr("Sold out — please remove it", "نفدت الكمية — يرجى إزالته") : tr(`Only ${product.stock} available`, `المتوفر ${product.stock} فقط`)}
                        </p>
                      )}
                    </div>
                    <div className="col-span-2 flex items-center justify-between gap-4 sm:col-span-1">
                      <div className="inline-flex items-center rounded-md border border-border bg-card">
                        <button type="button" className="p-2.5 disabled:opacity-40" disabled={line.quantity <= 1} onClick={() => setQuantity(key, line.quantity - 1)} aria-label={tr("Decrease quantity", "تقليل الكمية")}>
                          <Minus className="size-4" />
                        </button>
                        <span className="w-9 text-center">{line.quantity}</span>
                        <button type="button" className="p-2.5 disabled:opacity-40" disabled={line.quantity >= Math.min(product.stock, 99)} onClick={() => setQuantity(key, line.quantity + 1)} aria-label={tr("Increase quantity", "زيادة الكمية")}>
                          <Plus className="size-4" />
                        </button>
                      </div>
                      <span className="font-medium text-primary sm:hidden">{money(unit * line.quantity, lang)}</span>
                    </div>
                    <div className="hidden items-center gap-4 sm:flex">
                      <span className="w-24 text-end font-medium text-primary">{money(unit * line.quantity, lang)}</span>
                      <button type="button" className="p-2 text-muted-foreground hover:text-destructive" onClick={() => remove(key)} aria-label={tr("Remove", "إزالة")}>
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <button type="button" className="col-span-2 justify-self-start text-sm text-muted-foreground underline-offset-4 hover:text-destructive hover:underline sm:hidden" onClick={() => remove(key)}>
                      {tr("Remove", "إزالة")}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-8 flex flex-col items-stretch gap-4 sm:items-end">
              <div className="flex items-baseline justify-between gap-10 text-lg sm:justify-end">
                <span className="text-muted-foreground">{tr("Subtotal", "المجموع الفرعي")}</span>
                <span className="text-2xl font-medium text-primary">{money(subtotal, lang)}</span>
              </div>
              <p className="text-sm text-muted-foreground">{tr("Delivery is added at checkout.", "تُضاف رسوم التوصيل عند إتمام الطلب.")}</p>
              {tooMany ? (
                <Button size="lg" className="h-12 px-12 text-base" disabled>{tr("Checkout", "إتمام الطلب")}</Button>
              ) : (
                <Button asChild size="lg" className="h-12 px-12 text-base">
                  <Link to="/checkout">{tr("Checkout", "إتمام الطلب")}</Link>
                </Button>
              )}
            </div>
          </>
        )}
      </section>
    </StoreLayout>
  );
}
