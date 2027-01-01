import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, Loader2, MapPin } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionTitle, StoreLayout } from "@/components/store/StoreLayout";
import { PendingOrderNotice } from "@/components/store/PendingOrderNotice";
import { readPending, savePending } from "@/lib/pending-order";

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

/** The customer's details are kept only in their own browser, so no account is needed. */
const SAVED_KEY = "ja_address_v1";
const SAVED_FIELDS = ["name", "phone", "email", "zoneId", "area", "villa", "locationUrl", "address"] as const;
const EMPTY_FORM = { name: "", phone: "", email: "", zoneId: "", area: "", villa: "", locationUrl: "", address: "", notes: "" };

const Star = () => <span aria-hidden="true" className="text-destructive"> *</span>;

function Checkout() {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick, lang } = useLang();
  const { lines, ready, clear } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const quote = useServerFn(getQuote);
  const submit = useServerFn(submitOrder);
  const { zones, products } = data;

  const [form, setForm] = useState(EMPTY_FORM);
  const [remember, setRemember] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null");
      if (typeof raw !== "object" || raw === null) return;
      const saved = raw as Record<string, unknown>;
      const filled = Object.fromEntries(SAVED_FIELDS.map((k) => [k, typeof saved[k] === "string" ? saved[k].slice(0, 500) : ""]));
      setForm((f) => ({ ...f, ...filled }));
      setRemember(true);
      setHasSaved(true);
    } catch {
      // Unreadable saved details are ignored; the customer simply fills the form.
    }
  }, []);
  function forgetSaved() {
    try { localStorage.removeItem(SAVED_KEY); } catch { /* nothing to remove */ }
    setForm((f) => ({ ...EMPTY_FORM, notes: f.notes }));
    setRemember(false);
    setHasSaved(false);
    setErrors({});
  }
  const [locating, setLocating] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [codeInput, setCodeInput] = useState("");
  const [applied, setApplied] = useState<{ code: string; amount: number } | null>(null);
  const [codeError, setCodeError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const canPay = data.onlinePayment;

  // Back from the payment page, a phone can show this page exactly as it was left: go to the saved order instead.
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      const token = e.persisted ? readPending()?.token : undefined;
      if (!token) return;
      setLeaving(false);
      void navigate({ to: "/order/$token", params: { token }, replace: true });
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [navigate]);

  const rows = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ line, product, unit: unitPrice(product, line.choices, product.allows_logo && line.custom === true) }] : [];
  });
  const validLines = rows.map((r) => r.line);
  const missingLogo = rows.some((r) => r.product.allows_logo && r.line.custom === true && !r.line.logoPath);
  const subtotal = rows.reduce((sum, r) => sum + r.unit * r.line.quantity, 0);
  const zone = zones.find((z) => z.id === form.zoneId) ?? null;
  const discountAmount = applied?.amount ?? 0;
  const afterDiscount = subtotal - discountAmount;
  // When every city has the same fee, it is shown before a city is chosen.
  const firstZone = zones[0];
  const flatFee = firstZone && zones.every((z) => z.fee === firstZone.fee && z.free_over === null) ? firstZone.fee : null;
  const deliveryFee = !zone ? (flatFee ?? 0) : zone.free_over !== null && afterDiscount >= zone.free_over ? 0 : zone.fee;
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
    CUSTOM_UNAVAILABLE: tr("Custom Tray is not available for an item in your cart. Please remove it and add it again.", "خيار الصينية المخصصة غير متاح لأحد المنتجات في سلتك. يرجى إزالته وإضافته مجددًا."),
    LOGO_REQUIRED: tr("A custom tray in your cart has no logo. Please remove it and add it again with your logo.", "توجد صينية خاصة في سلتك بدون شعار. يرجى إزالتها وإضافتها مجددًا مع شعارك."),
    ONLINE_UNAVAILABLE: tr("Card payment is not available right now, so the order was not placed. Please contact us.", "الدفع بالبطاقة غير متاح حاليًا، لذلك لم يُرسل الطلب. يرجى التواصل معنا."),
    METHOD_UNAVAILABLE: tr("Card payment is not available right now, so the order was not placed. Please contact us.", "الدفع بالبطاقة غير متاح حاليًا، لذلك لم يُرسل الطلب. يرجى التواصل معنا."),
    DISCOUNT_INVALID: tr("The discount code can no longer be used. Please remove it.", "لم يعد رمز الخصم صالحًا. يرجى إزالته."),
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
    onSuccess: async (result, input) => {
      if (!result.ok) {
        toast.error(orderErrorText[result.error] ?? tr("Your order could not be placed. Please try again.", "تعذر إتمام طلبك. حاول مرة أخرى."));
        if (result.error === "DISCOUNT_INVALID") setApplied(null);
        await queryClient.invalidateQueries({ queryKey: storeQuery.queryKey });
        return;
      }
      try {
        if (remember) localStorage.setItem(SAVED_KEY, JSON.stringify(Object.fromEntries(SAVED_FIELDS.map((k) => [k, form[k].trim()]))));
        else localStorage.removeItem(SAVED_KEY);
      } catch {
        // Saving is a convenience; the order itself is already placed.
      }
      if (input.checkoutKey) savePending({ key: input.checkoutKey, token: result.token, orderNumber: result.orderNumber });
      if (result.existing) {
        toast.info(
          result.existing === "paid"
            ? tr("You already paid for this order. Here it is.", "سبق أن دفعتم هذا الطلب. هذه تفاصيله.")
            : tr("You have an order being paid. Check it before ordering again.", "لديكم طلب قيد الدفع. تحققوا منه قبل الطلب مجددًا."),
        );
      }
      // The order is saved: the cart is emptied. Ordering again before paying updates this same order.
      if (result.payUrl) setLeaving(true);
      if (result.existing !== "processing") clear();
      if (result.payUrl) {
        window.location.assign(result.payUrl);
        return;
      }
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
      paymentMethod: "online",
      language: lang,
    });
    const next: Errors = {};
    if (zones.length > 0 && !zone) next.zone = tr("Please choose your city or emirate.", "يرجى اختيار المدينة أو الإمارة.");
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name") next.name = tr("Please enter your full name.", "يرجى إدخال الاسم الكامل.");
        if (field === "phone") next.phone = tr("Please enter a valid UAE phone number, for example 0508060788 or +971508060788.", "يرجى إدخال رقم هاتف إماراتي صحيح، مثل 0508060788 أو ‎+971508060788.");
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
    const pending = readPending();
    const checkoutKey = pending?.key ?? crypto.randomUUID();
    // Saved before sending, so a retry after a lost connection still finds the same order.
    savePending({ ...pending, key: checkoutKey });
    place.mutate({ ...parsed.data, checkoutKey });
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

  if (leaving) {
    return (
      <StoreLayout>
        <section className="mx-auto max-w-xl px-4 py-24 text-center" role="status">
          <Loader2 className="mx-auto size-10 animate-spin text-primary" />
          <h1 className="mt-6 text-3xl text-primary">{tr("Taking you to secure payment…", "جارٍ نقلكم إلى الدفع الآمن…")}</h1>
          <p className="mt-3 text-muted-foreground">{tr("Your order is saved. Please do not close this page.", "تم حفظ طلبكم. يرجى عدم إغلاق هذه الصفحة.")}</p>
        </section>
      </StoreLayout>
    );
  }

  if (ready && rows.length === 0) {
    return (
      <StoreLayout>
        <section className="mx-auto max-w-xl px-4 py-20 text-center">
          <h1 className="text-3xl text-primary">{tr("Your cart is empty", "سلتك فارغة")}</h1>
          <PendingOrderNotice />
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
              {hasSaved && (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-accent px-4 py-3 text-sm">
                  <p>{tr("We filled in your saved details. You can edit anything below.", "عبّأنا بياناتكم المحفوظة. يمكنكم تعديل أي حقل أدناه.")}</p>
                  <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={forgetSaved}>{tr("Clear saved details", "مسح البيانات المحفوظة")}</button>
                </div>
              )}
              <div>
                <Label htmlFor="name">{tr("Full name", "الاسم الكامل")}<Star /></Label>
                <Input id="name" aria-required="true" autoComplete="name" maxLength={100} className="mt-1.5 bg-card" {...field("name")} />
                {err("name")}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="phone">{tr("Phone number", "رقم الهاتف")}<Star /></Label>
                  <Input id="phone" aria-required="true" type="tel" dir="ltr" autoComplete="tel" placeholder="05X XXX XXXX" maxLength={30} className="mt-1.5 bg-card" {...field("phone")} />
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
              {flatFee !== null && flatFee > 0 && (
                <p className="rounded-md border border-border bg-card px-4 py-3 text-sm">
                  {tr("Delivery fee:", "رسوم التوصيل:")} <span className="font-medium text-primary">{money(flatFee, lang)}</span> {tr("for all UAE locations.", "لجميع مناطق الإمارات.")}
                </p>
              )}
              {zones.length > 0 && (
                <div>
                  <Label htmlFor="zone">{tr("City / emirate", "المدينة / الإمارة")}<Star /></Label>
                  <Select key={hasSaved ? "saved" : "new"} value={form.zoneId} onValueChange={(v) => { setForm((f) => ({ ...f, zoneId: v })); clearError("zone"); }}>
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
              <div className="flex items-start gap-3">
                <Checkbox id="remember" className="mt-0.5" checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
                <Label htmlFor="remember" className="font-normal leading-snug">{tr("Save my details and delivery address on this device for my next order", "حفظ بياناتي وعنوان التوصيل على هذا الجهاز لطلبي القادم")}</Label>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-2xl text-primary">{tr("Payment", "الدفع")}</legend>
              <div className="rounded-md border border-border bg-card p-4 text-sm">
                <p className="flex items-center gap-2 font-medium"><CreditCard className="size-4 text-primary" /> {tr("Card payment — Ziina", "الدفع بالبطاقة — Ziina")}</p>
                {canPay ? (
                  <p className="mt-1 text-foreground/80">{tr("After you place the order, you pay on Ziina's secure page by card, or with Apple Pay or Google Pay where your device supports it. Your order is confirmed once the payment is received.", "بعد إرسال الطلب تدفعون في صفحة Ziina الآمنة بالبطاقة، أو عبر Apple Pay أو Google Pay إذا كان جهازكم يدعمها. يُؤكَّد طلبكم عند استلام الدفع.")}</p>
                ) : (
                  <p className="mt-1 text-destructive" role="alert">{tr("Card payment is not available right now, so orders cannot be placed. Please contact us.", "الدفع بالبطاقة غير متاح حاليًا، لذلك لا يمكن إرسال الطلبات. يرجى التواصل معنا.")}</p>
                )}
              </div>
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
                    {product.allows_logo && (
                      <span className="block text-xs text-muted-foreground">
                        <span className="block">{line.custom ? tr("Custom Tray", "صينية مخصصة") : tr("Regular Tray", "صينية عادية")}</span>
                        {line.logoPath && <span className="block truncate">{tr("Image", "الصورة")}: <span dir="ltr">{line.logoName ?? tr("attached", "مرفق")}</span></span>}
                        {line.note && <span className="block whitespace-pre-line break-words">{tr("Special requests", "طلبات خاصة")}: {line.note}</span>}
                      </span>
                    )}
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
                <dt className="text-muted-foreground">{tr("Delivery fee", "رسوم التوصيل")}</dt>
                <dd>{zones.length > 0 && !zone && flatFee === null ? tr("Choose your city", "اختر المدينة") : deliveryFee > 0 ? money(deliveryFee, lang) : tr("Free", "مجاني")}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-lg font-medium text-primary"><dt>{tr("Total", "الإجمالي")}</dt><dd>{money(total, lang)}</dd></div>
            </dl>
            <Button type="submit" size="lg" className="mt-6 h-12 w-full text-base" disabled={place.isPending || !ready || !canPay}>
              {place.isPending && <Loader2 className="animate-spin" />} {tr("Place order and pay", "إرسال الطلب والدفع")}
            </Button>
            <p className="mt-3 text-xs text-muted-foreground"><span aria-hidden="true" className="text-destructive">*</span> {tr("Required field", "حقل مطلوب")}</p>
          </aside>
        </form>
      </section>
    </StoreLayout>
  );
}
