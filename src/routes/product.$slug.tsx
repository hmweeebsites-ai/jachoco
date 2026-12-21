import { useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { useCart } from "@/lib/cart";
import { unitPrice } from "@/lib/pricing";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { StoreLayout } from "@/components/store/StoreLayout";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(storeQuery);
    const product = data.products.find((p) => p.slug === params.slug);
    if (!product) throw notFound();
    return { name: product.name_en, nameAr: product.name_ar, description: product.description_en };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "Product — AJ Chocolicious" }, { name: "robots", content: "noindex" }] };
    const title = `${loaderData.name} | ${loaderData.nameAr} — AJ Chocolicious`;
    const description = loaderData.description || `${loaderData.name} by AJ Chocolicious, handmade in the UAE. Order online for delivery.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  notFoundComponent: ProductNotFound,
  errorComponent: () => <ProductNotFound />,
  component: ProductPage,
});

function ProductNotFound() {
  const { tr } = useLang();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <h1 className="text-3xl text-primary">{tr("This product is no longer available", "هذا المنتج لم يعد متوفرًا")}</h1>
      <Button asChild>
        <Link to="/shop">{tr("Back to the shop", "العودة إلى المتجر")}</Link>
      </Button>
    </div>
  );
}

function ProductPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick, lang } = useLang();
  const { add } = useCart();
  const product = data.products.find((p) => p.slug === slug);
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [choices, setChoices] = useState<number[]>([]);

  if (!product) return <ProductNotFound />;

  const name = pick(product, "name");
  const description = pick(product, "description");
  const category = data.categories.find((c) => c.id === product.category_id);
  const picked = product.options.map((_, i) => choices[i] ?? 0);
  const price = unitPrice(product, picked);
  const soldOut = product.stock <= 0;
  const maxQty = Math.min(product.stock, 99);
  const image = product.images[imageIndex] ?? product.images[0];

  return (
    <StoreLayout>
      <section className="mx-auto max-w-6xl px-4 py-10">
        <nav className="text-sm text-muted-foreground" aria-label={tr("Breadcrumb", "مسار التنقل")}>
          <Link to="/shop" className="hover:text-primary">{tr("Shop", "المتجر")}</Link>
          {category && (
            <>
              {" / "}
              <Link to="/shop" search={{ category: category.slug }} className="hover:text-primary">{pick(category, "name")}</Link>
            </>
          )}
        </nav>
        <div className="mt-6 grid gap-10 md:grid-cols-2">
          <div>
            <div className="overflow-hidden rounded-md border border-border/70 bg-card">
              {image ? (
                <img src={image} alt={name} fetchPriority="high" className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center bg-secondary text-muted-foreground">{tr("No photo yet", "لا توجد صورة بعد")}</div>
              )}
            </div>
            {product.images.length > 1 && (
              <div className="mt-3 flex gap-3 overflow-x-auto">
                {product.images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setImageIndex(i)}
                    aria-label={tr(`Photo ${i + 1}`, `الصورة ${i + 1}`)}
                    className={`h-20 w-20 shrink-0 overflow-hidden rounded-md border-2 ${i === imageIndex ? "border-primary" : "border-transparent"}`}
                  >
                    <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <h1 className="text-4xl text-primary sm:text-5xl">{name}</h1>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-2xl font-medium text-foreground">{money(price, lang)}</span>
              {product.compare_at_price !== null && product.compare_at_price > product.price && (
                <s className="text-muted-foreground">{money(product.compare_at_price, lang)}</s>
              )}
            </div>
            {description && <p className="mt-6 whitespace-pre-line leading-relaxed text-foreground/80">{description}</p>}

            {product.options.map((group, gi) => (
              <fieldset key={gi} className="mt-7">
                <legend className="text-sm font-medium text-foreground">{pick(group, "name")}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {group.choices.map((choice, ci) => {
                    const selected = (choices[gi] ?? 0) === ci;
                    return (
                      <button
                        key={ci}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setChoices(product.options.map((_, i) => (i === gi ? ci : (choices[i] ?? 0))))}
                        className={`rounded-md border px-4 py-2 text-sm transition-colors ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary"}`}
                      >
                        {pick(choice, "label")}
                        {choice.price_delta !== 0 && <span className="ms-1 opacity-80">({choice.price_delta > 0 ? "+" : ""}{money(choice.price_delta, lang)})</span>}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <div className="inline-flex items-center rounded-md border border-border bg-card">
                <button type="button" className="p-3 disabled:opacity-40" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label={tr("Decrease quantity", "تقليل الكمية")}>
                  <Minus className="size-4" />
                </button>
                <span className="w-10 text-center" aria-live="polite">{quantity}</span>
                <button type="button" className="p-3 disabled:opacity-40" onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} disabled={quantity >= maxQty} aria-label={tr("Increase quantity", "زيادة الكمية")}>
                  <Plus className="size-4" />
                </button>
              </div>
              <Button
                size="lg"
                className="h-12 flex-1 text-base sm:flex-none sm:px-12"
                disabled={soldOut}
                onClick={() => {
                  add({ productId: product.id, quantity, choices: picked });
                  toast.success(tr(`${name} added to your cart`, `تمت إضافة ${name} إلى السلة`));
                }}
              >
                {soldOut ? tr("Sold out", "نفدت الكمية") : tr("Add to cart", "أضف إلى السلة")}
              </Button>
            </div>
            {!soldOut && product.stock <= 5 && (
              <p className="mt-3 text-sm text-chocolate">{tr(`Only ${product.stock} left`, `بقي ${product.stock} فقط`)}</p>
            )}
            <div className="mt-6">
              <Link to="/cart" className="text-sm text-primary underline-offset-4 hover:underline">{tr("View cart", "عرض السلة")}</Link>
            </div>
          </div>
        </div>
      </section>
    </StoreLayout>
  );
}
