import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { storeQuery } from "@/lib/store.queries";
import { getQuote, submitOrder } from "@/lib/store.functions";
import { orderSchema } from "@/lib/checkout-schema";
import { useLang } from "@/lib/i18n";
import { lineKey, useCart } from "@/lib/cart";
import { unitPrice } from "@/lib/pricing";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionTitle, StoreLayout } from "@/components/store/StoreLayout";

export const Route = createFileRoute("/checkout")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeQuery),
  head: () => ({
    meta: [
      { title: "Checkout — JA Chocolicious" },
      { name: "description", content: "Enter your details and delivery address to place your JA Chocolicious order." },
      { property: "og:title", content: "Checkout — JA Chocolicious" },
      { property: "og:description", content: "Enter your details and delivery address to place your order." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Checkout,
});

type Errors = Partial<Record<"name" | "phone" | "email" | "zone" | "area" | "villa" | "location", string>>;

const Star = () => <span aria-hidden="true" className="text-destructive"> *</span>;

function Checkout() {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick, lang } = useLang();
  const { lines, ready, clear } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const quote = useServerFn(getQuote);
  const submit = useServerFn(submitOrder);
  const { settings, zones, products } = data;

  const [form, setForm] = useState({ name: "", phone: "", email: "", zoneId: "", area: "", villa: "", locationUrl: "", address: "", notes: "" });
  const [locating, setLocating] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [codeInput, setCodeInput] = useState("");
  const [applied, setApplied] = useState<{ code: string; amount: number } | null>(null);
  const [codeError, setCodeError] = useState("");
  const methods = [
    ...(settings.payment.cod ? (["cod"] as const) : []),
    ...(settings.payment.bank_transfer ? (["bank_transfer"] as const) : []),
  ];
  const [method, setMethod] = useState<"cod" | "bank_transfer" | null>(null);
  const paymentMethod = method ?? methods[0] ?? "pending";

  const rows = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ line, product, unit: unitPrice(product, line.choices) }] : [];
  });
  const validLines = rows.map((r) => r.line);
  const missingLogo = rows.some((r) => r.product.allows_logo && !r.line.logoPath);
  const subtotal = rows.reduce((sum, r) => sum + r.unit * r.line.quantity, 0);
  const zone = zones.find((z) => z.id === form.zoneId) ?? null;
  const discountAmount = applied?.amount ?? 0;
  const afterDiscount = subtotal - discountAmount;
  const deliveryFee = !zone ? 0 : zone.free_over !== null && afterDiscount >= zone.free_over ? 0 : zone.fee;
  const total = afterDiscount + deliveryFee;

  const problemText: Record<string, string> = {
    NOT_FOUND: tr("This code does not exist.", "هذا الرمز غير موجود."),
    INACTIVE: tr("This code is not active.", "هذا الرمز غير مفعّل."),
    NOT_STARTED: tr("This code is not active yet.", "هذا الرمز لم يبدأ بعد."),
    EXPIRED: tr("This code has expired.", "انتهت صلاحية هذا الرمز."),
    USED_UP: tr("This code has been fully used.", "تم استخدام هذا الرمز بالكامل."),
    MIN_ORDER: tr("Your order is below the minimum for this code.", "طلبك أقل من الحد الأدنى لهذا الرمز."),
  };
  const orderErrorText: Record<string, string> = {
    OUT_OF_STOCK: tr("Some items are no longer available in that quantity. Please review your cart.", "بعض المنتجات لم تعد متوفرة بهذه الكمية. يرجى مراجعة السلة."),
    UNAVAILABLE: tr("An item in your cart is no longer available. Please review your cart.", "أحد المنتجات في سلتك لم يعد متوفرًا. يرجى مراجعة السلة."),
    ZONE_REQUIRED: tr("Please choose your city or emirate.", "يرجى اختيار المدينة أو الإمارة."),
    LOGO_REQUIRED: tr("A custom tray in your cart has no logo. Please remove it and add it again with your logo.", "توجد صينية خاصة في سلتك بدون شعار. يرجى إزالتها وإضافتها مجددًا مع شعارك."),
    DISCOUNT_INVALID: tr("The discount code can no longer be used. Please remove it.", "لم يعد رمز الخصم صالحًا. يرجى إزالته."),
    PAYMENT_METHOD: tr("That payment option is not available. Please refresh the page.", "طريقة الدفع غير متاحة. يرجى تحديث الصفحة."),
  };

  const applyCode = useMutation({
    mutationFn: (code: string) => quote({ data: { lines: validLines, zoneId: zone?.id ?? null, code } }),
    onSuccess: (result, code) => {
      if (!result.ok) {
        setCodeError(orderErrorText[result.error] ?? tr("The code could not be checked.", "تعذر التحقق من الرمز."));
        return;
      }
      if (result.discountProblem) {
        setApplied(null);
        setCodeError(problemText[result.discountProblem] ?? "");
        return;
      }
      setCodeError("");
      setApplied({ code: code.trim().toUpperCase(), amount: result.discountAmount });
    },
    onError: () => setCodeError(tr("The code could not be checked.", "تعذر التحقق من الرمز.")),
  });

  const place = useMutation({
    mutationFn: (input: z.infer<typeof orderSchema>) => submit({ data: input }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(orderErrorText[result.error] ?? tr("Your order could not be placed. Please try again.", "تعذر إتمام طلبك. حاول مرة أخرى."));
        if (result.error === "DISCOUNT_INVALID") setApplied(null);
        await queryClient.invalidateQueries({ queryKey: storeQuery.queryKey });
        return;
      }
      clear();
      await queryClient.invalidateQueries({ queryKey: storeQuery.queryKey });
      await navigate({ to: "/order/$token", params: { token: result.token } });
    },
    onError: () => toast.error(tr("Your order could not be placed. Please try again.", "تعذر إتمام طلبك. حاول مرة أخرى.")),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = orderSchema.safeParse({
      lines: validLines,
      zoneId: zone?.id ?? null,
      code: applied?.code ?? null,
      name: form.name,
      phone: form.phone,
      email: form.email.trim() ? form.email : null,
      area: form.area,
      villa: form.villa,
      locationUrl: form.locationUrl,
      address: form.address,
      notes: form.notes,
      paymentMethod,
      language: lang,
    });
    const next: Errors = {};
    if (zones.length > 0 && !zone) next.zone = tr("Please choose your city or emirate.", "يرجى اختيار المدينة أو الإمارة.");
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name") next.name = tr("Please enter your full name.", "يرجى إدخال الاسم الكامل.");
        if (field === "phone") next.phone = tr("Please enter a valid phone number.", "يرجى إدخال رقم هاتف صحيح.");
        if (field === "email") next.email = tr("Please enter a valid email, or leave it empty.", "يرجى إدخال بريد صحيح أو تركه فارغًا.");
        if (field === "area") next.area = tr("Please enter your area.", "يرجى إدخال المنطقة.");
        if (field === "villa") next.villa = tr("Please enter your villa number.", "يرجى إدخال رقم الفيلا.");
        if (field === "locationUrl")
          next.location = form.locationUrl.trim()
            ? tr("Please paste a full map link.", "يرجى لصق رابط خريطة كامل.")
            : tr("Please share your location or paste a map link.", "يرجى مشاركة موقعكم أو لصق رابط الخريطة.");
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) {
      toast.error(tr("Please complete the required fields.", "يرجى إكمال الحقول المطلوبة."));
      return;
    }
    if (missingLogo) {
      toast.error(orderErrorText["LOGO_REQUIRED"] ?? "");
      return;
    }
    place.mutate(parsed.data);
  }

  function shareLocation() {
    if (!("geolocation" in navigator)) {
      toast.error(tr("Your device cannot share its location here. Please paste a map link instead.", "لا يمكن لجهازك مشاركة الموقع هنا. يرجى لصق رابط الخريطة."));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setForm((f) => ({ ...f, locationUrl: `https://www.google.com/maps?q=${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}` }));
        clearError("location");
        toast.success(tr("Your location was added.", "تمت إضافة موقعك."));
      },
      () => {
        setLocating(false);
        toast.error(tr("We could not read your location. Please allow it, or paste a map link instead.", "تعذر تحديد موقعك. يرجى السماح بذلك أو لصق رابط الخريطة."));
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  /** A message disappears as soon as the customer starts correcting that field. */
  const clearError = (key: string) =>
    setErrors((prev) => (key in prev ? (Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)) as Errors) : prev));

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      clearError(key === "locationUrl" ? "location" : key);
    },
  });
  const err = (key: keyof Errors) => (errors[key] ? <p className="mt-1 text-sm text-destructive">{errors[key]}</p> : null);

  if (ready && rows.length === 0) {
    return (
      <StoreLayout>
        <section className="mx-auto max-w-xl px-4 py-20 text-center">
          <h1 className="text-3xl text-primary">{tr("Your cart is empty", "سلتك فارغة")}</h1>
          <Button asChild className="mt-6">
            <Link to="/shop">{tr("Browse the shop", "تصفّح المتجر")}</Link>
          </Button>
        </section>
      </StoreLayout>
    );
  }

  return (
    <StoreLayout>
      <section className="mx-auto max-w-5xl px-4 py-12">
        <SectionTitle page title={tr("Checkout", "إتمام الطلب")} />
        <form onSubmit={onSubmit} noValidate className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-8">
            <fieldset className="space-y-4">
              <legend className="text-2xl text-primary">{tr("Your details", "بياناتك")}</legend>
              <div>
                <Label htmlFor="name">{tr("Full name", "الاسم الكامل")}<Star /></Label>
                <Input id="name" aria-required="true" autoComplete="name" maxLength={100} className="mt-1.5 bg-card" {...field("name")} />
                {err("name")}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="phone">{tr("Phone number", "رقم الهاتف")}<Star /></Label>
                  <Input id="phone" aria-required="true" type="tel" dir="ltr" autoComplete="tel" placeholder="+971 5X XXX XXXX" maxLength={20} className="mt-1.5 bg-card" {...field("phone")} />
                  {err("phone")}
                </div>
                <div>
                  <Label htmlFor="email">{tr("Email (optional)", "البريد الإلكتروني (اختياري)")}</Label>
                  <Input id="email" type="email" dir="ltr" autoComplete="email" maxLength={255} className="mt-1.5 bg-card" {...field("email")} />
                  {err("email")}
                </div>
              </div>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="text-2xl text-primary">{tr("Delivery", "التوصيل")}</legend>
              {zones.length > 0 && (
                <div>
                  <Label htmlFor="zone">{tr("City / emirate", "المدينة / الإمارة")}<Star /></Label>
                  <Select value={form.zoneId} onValueChange={(v) => { setForm((f) => ({ ...f, zoneId: v })); clearError("zone"); }}>
                    <SelectTrigger id="zone" className="mt-1.5 bg-card">
                      <SelectValue placeholder={tr("Choose your city or emirate", "اختر المدينة أو الإمارة")} />
                    </SelectTrigger>
                    <SelectContent>
                      {zones.map((z) => (
                        <SelectItem key={z.id} value={z.id}>
                          {pick(z, "name")} — {z.fee > 0 ? money(z.fee, lang) : tr("Free delivery", "توصيل مجاني")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {err("zone")}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="area">{tr("Area", "المنطقة")}<Star /></Label>
                  <Input id="area" aria-required="true" maxLength={120} autoComplete="address-level2" className="mt-1.5 bg-card" {...field("area")} />
                  {err("area")}
                </div>
                <div>
                  <Label htmlFor="villa">{tr("Villa number", "رقم الفيلا")}<Star /></Label>
                  <Input id="villa" aria-required="true" maxLength={40} className="mt-1.5 bg-card" {...field("villa")} />
                  {err("villa")}
                </div>
              </div>
              <div>
                <Label htmlFor="location">{tr("Delivery location", "موقع التوصيل")}<Star /></Label>
                <p className="text-xs text-muted-foreground">{tr("Share your current location, or paste a map link (for example from Google Maps).", "شاركوا موقعكم الحالي، أو الصقوا رابط الخريطة (مثلًا من خرائط Google).")}</p>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Input id="location" aria-required="true" type="url" dir="ltr" inputMode="url" maxLength={500} placeholder="https://maps.app.goo.gl/…" className="bg-card" {...field("locationUrl")} />
                  <Button type="button" variant="outline" disabled={locating} onClick={shareLocation}>
                    {locating ? <Loader2 className="animate-spin" /> : <MapPin />} {tr("Share my location", "مشاركة موقعي")}
                  </Button>
                </div>
                {err("location")}
              </div>
              <div>
                <Label htmlFor="address">{tr("Street, landmark or directions (optional)", "الشارع أو علامة مميزة أو إرشادات (اختياري)")}</Label>
                <Textarea id="address" rows={2} maxLength={500} autoComplete="street-address" className="mt-1.5 bg-card" {...field("address")} />
              </div>
              <div>
                <Label htmlFor="notes">{tr("Order notes (optional)", "ملاحظات الطلب (اختياري)")}</Label>
                <Textarea id="notes" rows={2} maxLength={500} className="mt-1.5 bg-card" {...field("notes")} />
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-2xl text-primary">{tr("Payment", "الدفع")}</legend>
              {methods.length === 0 ? (
                <p className="rounded-md border border-border bg-card p-4 text-sm text-foreground/80">
                  {tr(
                    "No payment is taken now. After you place your order, we will contact you to confirm it and arrange payment.",
                    "لا يتم خصم أي مبلغ الآن. بعد إرسال طلبك سنتواصل معك لتأكيده وترتيب الدفع.",
                  )}
                </p>
              ) : (
                <RadioGroup value={paymentMethod} onValueChange={(v) => setMethod(v === "bank_transfer" ? "bank_transfer" : "cod")} className="gap-3">
                  {methods.map((m) => (
                    <Label key={m} htmlFor={`pay-${m}`} className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-card p-4 font-normal">
                      <RadioGroupItem id={`pay-${m}`} value={m} className="mt-0.5" />
                      <span>
                        <span className="block font-medium">{m === "cod" ? tr("Cash on delivery", "الدفع نقدًا عند الاستلام") : tr("Bank transfer", "تحويل بنكي")}</span>
                        {m === "bank_transfer" && pick(settings.payment, "bank_details") && (
                          <span className="mt-1 block whitespace-pre-line text-sm text-muted-foreground">{pick(settings.payment, "bank_details")}</span>
                        )}
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              )}
            </fieldset>
          </div>

          <aside className="h-fit rounded-md border border-border bg-card p-6 lg:sticky lg:top-28">
            <h2 className="text-2xl text-primary">{tr("Order summary", "ملخص الطلب")}</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {rows.map(({ line, product, unit }) => (
                <li key={lineKey(line)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <span className="min-w-0">
                    <span className="block truncate">{pick(product, "name")}</span>
                    <span className="text-muted-foreground">× {line.quantity}</span>
                  </span>
                  <span>{money(unit * line.quantity, lang)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 border-t border-border pt-4">
              <Label htmlFor="code">{tr("Discount code", "رمز الخصم")}</Label>
              {applied ? (
                <div className="mt-1.5 flex items-center justify-between rounded-md bg-accent px-3 py-2 text-sm">
                  <span className="font-medium" dir="ltr">{applied.code}</span>
                  <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setApplied(null); setCodeInput(""); }}>
                    {tr("Remove", "إزالة")}
                  </button>
                </div>
              ) : (
                <div className="mt-1.5 flex gap-2">
                  <Input id="code" dir="ltr" maxLength={40} value={codeInput} onChange={(e) => setCodeInput(e.target.value)} className="bg-background uppercase" />
                  <Button type="button" variant="outline" disabled={!codeInput.trim() || applyCode.isPending || validLines.length === 0} onClick={() => applyCode.mutate(codeInput)}>
                    {applyCode.isPending ? <Loader2 className="animate-spin" /> : tr("Apply", "تطبيق")}
                  </Button>
                </div>
              )}
              {codeError && !applied && <p className="mt-1 text-sm text-destructive">{codeError}</p>}
            </div>
            <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Subtotal", "المجموع الفرعي")}</dt><dd>{money(subtotal, lang)}</dd></div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-forest"><dt>{tr("Discount", "الخصم")}</dt><dd>−{money(discountAmount, lang)}</dd></div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{tr("Delivery", "التوصيل")}</dt>
                <dd>{zones.length > 0 && !zone ? tr("Choose your city", "اختر المدينة") : deliveryFee > 0 ? money(deliveryFee, lang) : tr("Free", "مجاني")}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-lg font-medium text-primary"><dt>{tr("Total", "الإجمالي")}</dt><dd>{money(total, lang)}</dd></div>
            </dl>
            <Button type="submit" size="lg" className="mt-6 h-12 w-full text-base" disabled={place.isPending || !ready}>
              {place.isPending && <Loader2 className="animate-spin" />} {tr("Place order", "إرسال الطلب")}
            </Button>
            <p className="mt-3 text-xs text-muted-foreground"><span aria-hidden="true" className="text-destructive">*</span> {tr("Required field", "حقل مطلوب")}</p>
          </aside>
        </form>
      </section>
    </StoreLayout>
  );
}
