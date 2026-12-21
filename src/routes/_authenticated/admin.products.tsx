import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, ImagePlus, Loader2, Pencil, Plus, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useFlushNotifications } from "@/lib/admin-notifications";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { removeImage, uploadImage } from "@/lib/admin";
import { asImages, asOptions } from "@/lib/catalog";
import type { OptionGroup } from "@/lib/pricing";
import { useLang } from "@/lib/i18n";
import { downloadCsv } from "@/lib/csv";
import { fillNames, money, slugify } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BiField, Confirm, Field, Loading, LoadError, PageHeader, uploadErrorText } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/products")({
  validateSearch: z.object({ q: z.string().optional() }),
  component: Products,
});

type Product = Tables<"products">;
type Draft = {
  id: string | null;
  name_en: string; name_ar: string; description_en: string; description_ar: string;
  category_id: string; price: string; custom_price: string; compare_at_price: string; stock: string; low_stock_threshold: string;
  is_active: boolean; is_featured: boolean; allows_logo: boolean; images: string[]; options: OptionGroup[];
};
const emptyDraft: Draft = { id: null, name_en: "", name_ar: "", description_en: "", description_ar: "", category_id: "none", price: "", custom_price: "", compare_at_price: "", stock: "0", low_stock_threshold: "5", is_active: true, is_featured: false, allows_logo: false, images: [], options: [] };

function Products() {
  const { tr, lang, pick } = useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["admin"] }), queryClient.invalidateQueries({ queryKey: ["store"] })]);

  const products = useQuery({
    queryKey: ["admin", "products", "all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").order("sort_order").order("id").limit(1000);
      if (error) throw error;
      return data;
    },
  });
  const categories = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("*").order("sort_order").order("id");
      if (error) throw error;
      return data;
    },
  });

  const flush = useFlushNotifications();
  const patch = useMutation({
    mutationFn: async ({ ids, values }: { ids: string[]; values: { is_active?: boolean; stock?: number } }) => {
      const { error } = await supabase.from("products").update(values).in("id", ids);
      if (error) throw error;
    },
    onSuccess: async () => { flush(); setSelected([]); await refresh(); },
    onError: () => toast.error(tr("The change was not saved. Check your internet connection and try again.", "لم يُحفظ التغيير. تحقق من اتصال الإنترنت وحاول مرة أخرى.")),
  });
  const remove = useMutation({
    mutationFn: async (ids: string[]) => {
      const rows = (products.data ?? []).filter((p) => ids.includes(p.id));
      const { error } = await supabase.from("products").delete().in("id", ids);
      if (error) throw error;
      await Promise.all(rows.flatMap((p) => asImages(p.images).map((url) => removeImage(url))));
    },
    onSuccess: async () => { toast.success(tr("Deleted", "تم الحذف")); setSelected([]); await refresh(); },
    onError: () => toast.error(tr("The product could not be deleted.", "تعذر حذف المنتج.")),
  });

  if (products.isPending || categories.isPending) return <Loading />;
  if (products.isError || categories.isError) return <LoadError retry={() => { void products.refetch(); void categories.refetch(); }} />;

  const q = (search.q ?? "").trim().toLowerCase();
  const rows = products.data.filter((p) => !q || p.name_en.toLowerCase().includes(q) || p.name_ar.includes(q));
  const categoryName = (id: string | null) => { const c = categories.data.find((x) => x.id === id); return c ? pick(c, "name") : "—"; };
  const edit = (p: Product) =>
    setDraft({
      id: p.id, name_en: p.name_en, name_ar: p.name_ar, description_en: p.description_en, description_ar: p.description_ar,
      category_id: p.category_id ?? "none", price: String(p.price), custom_price: p.custom_price === null ? "" : String(p.custom_price), compare_at_price: p.compare_at_price === null ? "" : String(p.compare_at_price),
      stock: String(p.stock), low_stock_threshold: String(p.low_stock_threshold), is_active: p.is_active, is_featured: p.is_featured, allows_logo: p.allows_logo,
      images: asImages(p.images), options: asOptions(p.options),
    });

  const stockInput = (p: Product) => (
    <Input
      key={`${p.id}-${p.stock}`}
      type="number" min={0} inputMode="numeric" defaultValue={p.stock} aria-label={tr(`Stock of ${p.name_en}`, `مخزون ${p.name_ar}`)}
      className={`h-9 w-20 bg-background ${p.stock <= p.low_stock_threshold ? "border-destructive text-destructive" : ""}`}
      onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== p.stock) patch.mutate({ ids: [p.id], values: { stock: n } }); }}
    />
  );
  const visibleSwitch = (p: Product) => <Switch checked={p.is_active} onCheckedChange={(v) => patch.mutate({ ids: [p.id], values: { is_active: v } })} aria-label={tr(`Show ${p.name_en} in the store`, `إظهار ${p.name_ar} في المتجر`)} />;

  return (
    <>
      <PageHeader
        title={tr("Products", "المنتجات")}
        hint={tr("Type a new stock number right in the list. Press Edit to change a price, photo or name.", "اكتب رقم المخزون الجديد مباشرة في القائمة. اضغط تعديل لتغيير السعر أو الصورة أو الاسم.")}
        actions={
          <>
            <Button variant="outline" onClick={() => downloadCsv("products.csv", ["Name (EN)", "Name (AR)", "Category", "Price", "Stock", "Visible"], rows.map((p) => [p.name_en, p.name_ar, categories.data.find((c) => c.id === p.category_id)?.name_en ?? "", p.price, p.stock, p.is_active ? "Yes" : "No"]))}>
              <Download /> {tr("Download as spreadsheet", "تنزيل كجدول بيانات")}
            </Button>
            <Button onClick={() => setDraft({ ...emptyDraft, category_id: categories.data[0]?.id ?? "none" })}><Plus /> {tr("Add product", "إضافة منتج")}</Button>
          </>
        }
      />
      <label className="relative block max-w-sm">
        <span className="sr-only">{tr("Search products", "ابحث عن منتج")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="bg-card ps-9" placeholder={tr("Search products", "ابحث عن منتج")} value={search.q ?? ""} onChange={(e) => void navigate({ to: ".", replace: true, search: e.target.value ? { q: e.target.value } : {} })} />
      </label>

      {selected.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md bg-accent p-3 text-sm">
          <span className="font-medium">{tr(`${selected.length} selected`, `${selected.length} محدد`)}</span>
          <Button size="sm" variant="outline" onClick={() => patch.mutate({ ids: selected, values: { is_active: true } })}>{tr("Show in store", "إظهار في المتجر")}</Button>
          <Button size="sm" variant="outline" onClick={() => patch.mutate({ ids: selected, values: { is_active: false } })}>{tr("Hide from store", "إخفاء من المتجر")}</Button>
          <Confirm
            trigger={<Button size="sm" variant="outline" className="text-destructive">{tr("Delete", "حذف")}</Button>}
            title={tr("Delete the selected products?", "حذف المنتجات المحددة؟")}
            text={tr("They are removed from the store for good. Past orders keep their details.", "ستُحذف نهائيًا من المتجر. الطلبات السابقة تحتفظ بتفاصيلها.")}
            confirmLabel={tr("Delete", "حذف")}
            onConfirm={() => remove.mutate(selected)}
          />
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>{tr("Clear", "إلغاء التحديد")}</Button>
        </div>
      )}

      <div className="mt-4">
        {rows.length === 0 ? (
          <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">{q ? tr("No products match your search.", "لا توجد منتجات تطابق بحثك.") : tr("No products yet. Add your first product.", "لا توجد منتجات بعد. أضف أول منتج.")}</p>
        ) : (
          <>
          <ul className="space-y-3 md:hidden">
            {rows.map((p) => (
              <li key={p.id} className="rounded-md border border-border bg-card p-4">
                <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3">
                  <Checkbox checked={selected.includes(p.id)} onCheckedChange={(v) => setSelected((s) => (v === true ? [...s, p.id] : s.filter((id) => id !== p.id)))} aria-label={tr(`Select ${p.name_en}`, `تحديد ${p.name_ar}`)} />
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-border bg-secondary">{asImages(p.images)[0] && <img src={asImages(p.images)[0]} alt="" className="h-full w-full object-cover" />}</div>
                  <div className="min-w-0">
                    <p className="font-medium">{pick(p, "name")}</p>
                    <p className="text-sm text-muted-foreground">{money(p.price, lang)}{p.allows_logo && p.custom_price !== null ? ` · ${tr("Custom", "مخصصة")} ${money(p.custom_price, lang)}` : ""}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
                  <span className="flex items-center gap-2">{tr("Stock", "المخزون")} {stockInput(p)}</span>
                  <span className="flex items-center gap-2">{visibleSwitch(p)} {p.is_active ? tr("In store", "ظاهر") : tr("Hidden", "مخفي")}</span>
                  <Button size="sm" variant="outline" onClick={() => edit(p)}><Pencil /> {tr("Edit", "تعديل")}</Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-md border border-border bg-card md:block">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="w-10 p-3"><Checkbox checked={rows.every((r) => selected.includes(r.id))} onCheckedChange={(v) => setSelected(v === true ? rows.map((r) => r.id) : [])} aria-label={tr("Select all", "تحديد الكل")} /></th>
                  <th className="p-3 text-start font-medium">{tr("Product", "المنتج")}</th>
                  <th className="p-3 text-start font-medium">{tr("Category", "الفئة")}</th>
                  <th className="p-3 text-start font-medium">{tr("Price", "السعر")}</th>
                  <th className="p-3 text-start font-medium">{tr("Stock", "المخزون")}</th>
                  <th className="p-3 text-start font-medium">{tr("Visible", "ظاهر")}</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3"><Checkbox checked={selected.includes(p.id)} onCheckedChange={(v) => setSelected((s) => (v === true ? [...s, p.id] : s.filter((id) => id !== p.id)))} aria-label={p.name_en} /></td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-border bg-secondary">{asImages(p.images)[0] && <img src={asImages(p.images)[0]} alt="" className="h-full w-full object-cover" />}</div>
                        <div className="min-w-0"><p className="truncate font-medium">{pick(p, "name")}</p>{p.is_featured && <p className="text-xs text-chocolate">{tr("On homepage", "في الصفحة الرئيسية")}</p>}</div>
                      </div>
                    </td>
                    <td className="p-3">{categoryName(p.category_id)}</td>
                    <td className="p-3 whitespace-nowrap">{money(p.price, lang)}</td>
                    <td className="p-3">
                      {stockInput(p)}
                    </td>
                    <td className="p-3">{visibleSwitch(p)}</td>
                    <td className="p-3 text-end"><Button size="sm" variant="outline" onClick={() => edit(p)}><Pencil /> {tr("Edit", "تعديل")}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {draft && <ProductDialog draft={draft} setDraft={setDraft} categories={categories.data} onSaved={refresh} />}
    </>
  );
}

function ProductDialog({ draft, setDraft, categories, onSaved }: { draft: Draft; setDraft: (d: Draft | null) => void; categories: Tables<"categories">[]; onSaved: () => Promise<unknown> }) {
  const { tr, pick } = useLang();
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  // The rarely used fields stay closed unless this product already uses one of them.
  const [more, setMore] = useState(() => Boolean(draft.description_en || draft.description_ar || draft.compare_at_price || draft.is_featured || draft.options.length > 0));
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  const flush = useFlushNotifications();
  const save = useMutation({
    mutationFn: async () => {
      const price = Number(draft.price);
      const names = fillNames(draft.name_en, draft.name_ar);
      if (!names) throw new Error(tr("Enter the product name in at least one language.", "أدخل اسم المنتج بلغة واحدة على الأقل."));
      if (!draft.price.trim() || !Number.isFinite(price) || price < 0) throw new Error(tr("Enter a valid price.", "أدخل سعرًا صحيحًا."));
      const values = {
        ...names, description_en: draft.description_en.trim(), description_ar: draft.description_ar.trim(),
        category_id: draft.category_id === "none" ? null : draft.category_id, price,
        custom_price: draft.custom_price.trim() && Number.isFinite(Number(draft.custom_price)) && Number(draft.custom_price) >= 0 ? Number(draft.custom_price) : null,
        compare_at_price: draft.compare_at_price.trim() ? Math.max(0, Number(draft.compare_at_price) || 0) : null,
        stock: Math.max(0, Math.round(Number(draft.stock) || 0)), low_stock_threshold: Math.max(0, Math.round(Number(draft.low_stock_threshold) || 0)),
        is_active: draft.is_active, is_featured: draft.is_featured, allows_logo: draft.allows_logo, images: draft.images as NonNullable<Json>,
        options: draft.options.map((g) => ({ ...g, choices: g.choices.filter((c) => c.label_en.trim() || c.label_ar.trim()) })).filter((g) => g.choices.length > 0) as unknown as NonNullable<Json>,
      };
      const result = draft.id
        ? await supabase.from("products").update(values).eq("id", draft.id)
        : await supabase.from("products").insert({ ...values, slug: `${slugify(names.name_en)}-${crypto.randomUUID().slice(0, 4)}` });
      if (result.error) throw new Error(tr("The product was not saved. Check your internet connection and press Save again.", "لم يُحفظ المنتج. تحقق من اتصال الإنترنت واضغط حفظ مرة أخرى."));
    },
    onSuccess: async () => { flush(); toast.success(tr("Product saved", "تم حفظ المنتج")); await onSaved(); setDraft(null); },
    onError: (e) => setError(e.message),
  });

  async function addImages(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files)) urls.push(await uploadImage(f, "products"));
      set({ images: [...draft.images, ...urls] });
    } catch (e) {
      toast.error(uploadErrorText(e, tr));
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }
  const setGroup = (gi: number, patch: Partial<OptionGroup>) => set({ options: draft.options.map((g, i) => (i === gi ? { ...g, ...patch } : g)) });

  return (
    <Dialog open onOpenChange={(open) => { if (!open) setDraft(null); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{draft.id ? tr("Edit product", "تعديل المنتج") : tr("Add product", "إضافة منتج")}</DialogTitle>
          <DialogDescription>{tr("Only a name and a price are needed. Write the name in one language and it is used for both.", "المطلوب فقط اسم وسعر. اكتب الاسم بلغة واحدة ويُستخدم للغتين.")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div>
            <Label asChild><span>{tr("Photos", "الصور")}</span></Label>
            <p className="text-xs text-muted-foreground">{tr("The first photo is the main one. Use the star to make another photo the main one.", "الصورة الأولى هي الرئيسية. استخدم النجمة لجعل صورة أخرى رئيسية.")}</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {draft.images.map((url, i) => (
                <div key={url} className={`relative h-24 w-24 overflow-hidden rounded-md border-2 ${i === 0 ? "border-primary" : "border-border"}`}>
                  <img src={url} alt="" className="h-full w-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 flex justify-between bg-foreground/60 p-1 text-background">
                    <button type="button" disabled={i === 0} onClick={() => set({ images: [url, ...draft.images.filter((u) => u !== url)] })} aria-label={tr("Make main photo", "اجعلها الصورة الرئيسية")} className="disabled:opacity-40"><Star className="size-4" /></button>
                    <button type="button" onClick={() => { void removeImage(url); set({ images: draft.images.filter((u) => u !== url) }); }} aria-label={tr("Delete photo", "حذف الصورة")}><Trash2 className="size-4" /></button>
                  </div>
                </div>
              ))}
              <input ref={file} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => void addImages(e.target.files)} />
              <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input text-xs text-muted-foreground hover:border-primary hover:text-primary">
                {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />} {tr("Add photos", "إضافة صور")}
              </button>
            </div>
          </div>

          <BiField label={tr("Name", "الاسم")} en={draft.name_en} ar={draft.name_ar} onEn={(v) => set({ name_en: v })} onAr={(v) => set({ name_ar: v })} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={draft.allows_logo ? tr("Regular Tray price (AED)", "سعر الصينية العادية (درهم)") : tr("Price (AED)", "السعر (درهم)")} type="number" dir="ltr" value={draft.price} onChange={(v) => set({ price: v })} />
            <Field label={tr("Stock", "المخزون")} type="number" dir="ltr" value={draft.stock} onChange={(v) => set({ stock: v })} hint={tr("How many you can sell now. It goes down with every order.", "الكمية المتاحة للبيع الآن. تنقص مع كل طلب.")} />
            <div>
              <Label>{tr("Category", "الفئة")}</Label>
              <Select value={draft.category_id} onValueChange={(v) => set({ category_id: v })}>
                <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tr("No category", "بدون فئة")}</SelectItem>
                  {categories.map((c) => <SelectItem key={c.id} value={c.id}>{pick(c, "name")}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <label className="flex items-center gap-2 text-sm"><Switch checked={draft.is_active} onCheckedChange={(v) => set({ is_active: v })} /> {tr("Show in the store", "إظهار في المتجر")}</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={draft.allows_logo} onCheckedChange={(v) => set({ allows_logo: v })} /> {tr("This is a tray (customers choose Regular or Custom)", "هذا المنتج صينية (يختار العميل عادية أو مخصصة)")}</label>
          </div>
          {draft.allows_logo && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr("Custom Tray price (AED)", "سعر الصينية المخصصة (درهم)")} type="number" dir="ltr" value={draft.custom_price} onChange={(v) => set({ custom_price: v })} hint={tr("The full price of a tray with the customer's logo. Leave it empty and customers cannot order a Custom Tray.", "السعر الكامل للصينية التي تحمل شعار العميل. اتركه فارغًا فلا يستطيع العملاء طلب صينية مخصصة.")} />
            </div>
          )}

          <div className="rounded-md border border-border">
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start text-sm">
              <span><span className="font-medium">{tr("More options", "خيارات إضافية")}</span> <span className="text-muted-foreground">— {tr("description, offer price, stock alert, homepage, sizes", "الوصف، سعر العرض، تنبيه المخزون، الصفحة الرئيسية، الأحجام")}</span></span>
              <ChevronDown className={`size-4 shrink-0 transition-transform ${more ? "rotate-180" : ""}`} />
            </button>
            {more && (
              <div className="space-y-5 border-t border-border p-4">
                <BiField label={tr("Description", "الوصف")} rows={3} en={draft.description_en} ar={draft.description_ar} onEn={(v) => set({ description_en: v })} onAr={(v) => set({ description_ar: v })} hint={tr("Optional. Shown on the product page.", "اختياري. يظهر في صفحة المنتج.")} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={tr("Price before offer (optional)", "السعر قبل العرض (اختياري)")} type="number" dir="ltr" value={draft.compare_at_price} onChange={(v) => set({ compare_at_price: v })} hint={tr("If filled, it is shown crossed out next to the price.", "عند تعبئته يظهر مشطوبًا بجانب السعر.")} />
                  <Field label={tr("Low-stock alert at", "تنبيه المخزون المنخفض عند")} type="number" dir="ltr" value={draft.low_stock_threshold} onChange={(v) => set({ low_stock_threshold: v })} hint={tr("You get an alert when stock reaches this number.", "يصلك تنبيه عند وصول المخزون إلى هذا الرقم.")} />
                </div>
                  <label className="flex items-center gap-2 text-sm"><Switch checked={draft.is_featured} onCheckedChange={(v) => set({ is_featured: v })} /> {tr("Show on the homepage", "عرض في الصفحة الرئيسية")}</label>
                <div>
                  <Label asChild><span>{tr("Options (optional)", "الخيارات (اختياري)")}</span></Label>
                  <p className="text-xs text-muted-foreground">{tr("Use options when a product comes in versions the customer chooses from, such as size. Each choice can add to the price.", "استخدم الخيارات عندما يتوفر المنتج بأنواع يختار منها العميل مثل الحجم. كل اختيار يمكن أن يضيف إلى السعر.")}</p>
                  <div className="mt-2 space-y-4">
                    {draft.options.map((g, gi) => (
                      <div key={gi} className="rounded-md border border-border p-3">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                          <Field label={tr("Option name — English", "اسم الخيار — الإنجليزية")} dir="ltr" placeholder="Size" value={g.name_en} onChange={(v) => setGroup(gi, { name_en: v })} />
                          <Field label={tr("Option name — Arabic", "اسم الخيار — العربية")} dir="rtl" placeholder="الحجم" value={g.name_ar} onChange={(v) => setGroup(gi, { name_ar: v })} />
                          <Button type="button" size="icon" variant="ghost" className="text-destructive" onClick={() => set({ options: draft.options.filter((_, i) => i !== gi) })} aria-label={tr("Remove option", "إزالة الخيار")}><X /></Button>
                        </div>
                        <div className="mt-3 space-y-2">
                          {g.choices.map((c, ci) => {
                            const setChoice = (patch: Partial<typeof c>) => setGroup(gi, { choices: g.choices.map((x, i) => (i === ci ? { ...x, ...patch } : x)) });
                            return (
                              <div key={ci} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_auto] gap-2">
                                <Input dir="ltr" placeholder={tr("Choice (English)", "الاختيار (الإنجليزية)")} aria-label={tr("Choice (English)", "الاختيار (الإنجليزية)")} value={c.label_en} onChange={(e) => setChoice({ label_en: e.target.value })} className="bg-background" />
                                <Input dir="rtl" placeholder={tr("Choice (Arabic)", "الاختيار (العربية)")} aria-label={tr("Choice (Arabic)", "الاختيار (العربية)")} value={c.label_ar} onChange={(e) => setChoice({ label_ar: e.target.value })} className="bg-background" />
                                <Input type="number" dir="ltr" placeholder="+AED" aria-label={tr("Extra price", "السعر الإضافي")} value={c.price_delta === 0 ? "" : c.price_delta} onChange={(e) => setChoice({ price_delta: Number(e.target.value) || 0 })} className="bg-background" />
                                <Button type="button" size="icon" variant="ghost" onClick={() => setGroup(gi, { choices: g.choices.filter((_, i) => i !== ci) })} aria-label={tr("Remove choice", "إزالة الاختيار")}><X /></Button>
                              </div>
                            );
                          })}
                          <Button type="button" size="sm" variant="outline" onClick={() => setGroup(gi, { choices: [...g.choices, { label_en: "", label_ar: "", price_delta: 0 }] })}><Plus /> {tr("Add choice", "إضافة اختيار")}</Button>
                        </div>
                      </div>
                    ))}
                    <Button type="button" size="sm" variant="outline" onClick={() => set({ options: [...draft.options, { name_en: "", name_ar: "", choices: [{ label_en: "", label_ar: "", price_delta: 0 }] }] })}><Plus /> {tr("Add option", "إضافة خيار")}</Button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setDraft(null)}>{tr("Cancel", "إلغاء")}</Button>
          <Button disabled={save.isPending || uploading} onClick={() => { setError(""); save.mutate(); }}>{save.isPending && <Loader2 className="animate-spin" />} {tr("Save product", "حفظ المنتج")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
