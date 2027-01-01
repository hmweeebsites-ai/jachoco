import { useState } from "react";
import { shrinkImage } from "@/lib/shrink-image";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Minus, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { useCart } from "@/lib/cart";
import { unitPrice } from "@/lib/pricing";
import { money } from "@/lib/format";
import { uploadCustomerLogo } from "@/lib/store.functions";
import { LOGO_MAX_BYTES } from "@/lib/checkout-schema";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { StoreLayout } from "@/components/store/StoreLayout";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(storeQuery);
    const product = data.products.find((p) => p.slug === params.slug);
    if (!product) throw notFound();
    return { name: product.name_en, nameAr: product.name_ar, description: product.description_en };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "Product — JA Chocolicious" }, { name: "robots", content: "noindex" }] };
    const title = `${loaderData.name} | ${loaderData.nameAr} — JA Chocolicious`;
    const description = loaderData.description || `${loaderData.name} by JA Chocolicious, handmade in the UAE. Order online for delivery.`;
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
  component: ProductRoute,
});

/** Each product starts with an empty form: one tray's image and note never carry over to another. */
function ProductRoute() {
  const { slug } = Route.useParams();
  return <ProductPage key={slug} />;
}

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
  const [logo, setLogo] = useState<{ path: string; name: string; preview: string } | null>(null);
  const [note, setNote] = useState("");
  const [logoMissing, setLogoMissing] = useState(false);
  const [custom, setCustom] = useState(false);
  const sendLogo = useServerFn(uploadCustomerLogo);
  const uploadLogo = useMutation({
    mutationFn: async (chosen: File) => {
      const file = await shrinkImage(chosen, LOGO_MAX_BYTES);
      if (file.size > LOGO_MAX_BYTES) return { result: { ok: false as const, error: "SIZE" as const }, file };
      const body = new FormData();
      body.append("file", file);
      return { result: await sendLogo({ data: body }), file };
    },
    onSuccess: ({ result, file }) => {
      if (result.ok) {
        setLogo({ path: result.path, name: file.name, preview: URL.createObjectURL(file) });
        return;
      }
      const text =
        result.error === "SIZE"
          ? tr("The file is too large. Please choose one under 5 MB.", "الملف كبير جدًا. يرجى اختيار ملف أقل من 5 ميغابايت.")
          : result.error === "TYPE"
            ? tr("Please upload a PNG or JPG image.", "يرجى رفع صورة بصيغة PNG أو JPG.")
            : tr("The image could not be uploaded. Please try again.", "تعذر رفع الصورة. حاول مرة أخرى.");
      toast.error(text);
    },
    onError: () => toast.error(tr("The image could not be uploaded. Please try again.", "تعذر رفع الصورة. حاول مرة أخرى.")),
  });

  if (!product) return <ProductNotFound />;

  const name = pick(product, "name");
  const description = pick(product, "description");
  const category = data.categories.find((c) => c.id === product.category_id);
  const picked = product.options.map((_, i) => choices[i] ?? 0);
  const customAvailable = product.allows_logo && product.custom_price !== null;
  const isCustom = customAvailable && custom;
  const price = unitPrice(product, picked, isCustom);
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
              {!isCustom && product.compare_at_price !== null && product.compare_at_price > product.price && (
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

            {product.allows_logo && (
              <fieldset className="mt-7 space-y-4 rounded-md border border-border bg-card p-4">
                <legend className="px-1 text-sm font-medium text-foreground">{tr("Order type", "نوع الطلب")}</legend>
                <RadioGroup value={isCustom ? "custom" : "regular"} onValueChange={(v) => { setCustom(v === "custom"); setLogoMissing(false); }} className="grid gap-3 sm:grid-cols-2">
                  <Label htmlFor="tray-regular" className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-background p-3 font-normal has-[[data-state=checked]]:border-primary">
                    <RadioGroupItem id="tray-regular" value="regular" className="mt-0.5" />
                    <span>
                      <span className="block font-medium">{tr("Regular Tray", "صينية عادية")} — {money(unitPrice(product, picked), lang)}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{tr("The tray as shown, no logo needed.", "الصينية كما هي، بدون شعار.")}</span>
                    </span>
                  </Label>
                  <Label htmlFor="tray-custom" className={`${customAvailable ? "cursor-pointer" : "cursor-not-allowed opacity-60"} flex items-start gap-3 rounded-md border border-border bg-background p-3 font-normal has-[[data-state=checked]]:border-primary`}>
                    <RadioGroupItem id="tray-custom" value="custom" className="mt-0.5" disabled={!customAvailable} />
                    <span>
                      <span className="block font-medium">{tr("Custom Tray", "صينية مخصصة")}{customAvailable && <> — {money(unitPrice(product, picked, true), lang)}</>}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{customAvailable ? tr("Made with your logo.", "تُحضّر بشعاركم.") : tr("Not available for this tray yet.", "غير متاحة لهذه الصينية حاليًا.")}</span>
                    </span>
                  </Label>
                </RadioGroup>
                {isCustom && (<>
                <div>
                  <Label htmlFor="tray-logo">{tr("Your logo or image", "شعارك أو صورتك")}<span aria-hidden="true" className="text-destructive"> *</span></Label>
                  <p className="text-xs text-muted-foreground">{tr("A PNG or JPG picture from your phone or computer.", "صورة PNG أو JPG من هاتفكم أو جهازكم.")}</p>
                  {logo ? (
                    <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                      <img src={logo.preview} alt={tr("Your image", "صورتك")} className="size-14 rounded-sm border border-border bg-white object-contain" />
                      <span className="truncate" dir="ltr">{logo.name}</span>
                      <button type="button" className="p-2 text-muted-foreground hover:text-destructive" aria-label={tr("Remove image", "إزالة الصورة")} onClick={() => setLogo(null)}>
                        <X className="size-4" />
                      </button>
                    </div>
                  ) : (
                    <label htmlFor="tray-logo" className={`mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border bg-background px-4 py-4 text-sm hover:border-primary ${uploadLogo.isPending ? "pointer-events-none opacity-60" : ""}`}>
                      {uploadLogo.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                      {uploadLogo.isPending ? tr("Uploading…", "جارٍ الرفع…") : tr("Upload an image", "ارفع صورة")}
                    </label>
                  )}
                  <input
                    id="tray-logo"
                    aria-required="true"
                    type="file"
                    accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                    className="sr-only"
                    disabled={uploadLogo.isPending || logo !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) { setLogoMissing(false); uploadLogo.mutate(file); }
                    }}
                  />
                  {logoMissing && !logo && <p role="alert" className="mt-1 text-sm text-destructive">{tr("Please upload your logo to order a Custom Tray.", "يرجى رفع شعارك لطلب الصينية المخصصة.")}</p>}
                </div>
                <div>
                  <Label htmlFor="tray-note">{tr("Special requests and instructions (optional)", "طلبات وتعليمات خاصة (اختياري)")}</Label>
                  <Textarea id="tray-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5 bg-background" />
                </div>
                </>)}
              </fieldset>
            )}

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
                disabled={soldOut || uploadLogo.isPending}
                onClick={() => {
                  if (isCustom && !logo) {
                    setLogoMissing(true);
                    return;
                  }
                  add({
                    productId: product.id,
                    quantity,
                    choices: picked,
                    ...(isCustom && logo ? { custom: true, logoPath: logo.path, logoName: logo.name } : {}),
                    ...(isCustom && note.trim() ? { note: note.trim() } : {}),
                  });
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
