import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { dateOnly, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Confirm, Field, Loading, LoadError, PageHeader } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/discounts")({ component: Discounts });

type Draft = { id: string | null; code: string; kind: "percent" | "fixed"; value: string; min_order: string; starts: string; ends: string; max_uses: string; is_active: boolean; note: string };

// Dates are entered as UAE days: a code starts at 00:00 and ends at 23:59 UAE time.
const toDay = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(iso)) : "");

function Discounts() {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "discounts"] });
  const list = useQuery({
    queryKey: ["admin", "discounts"],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("discounts").select("*").order("created_at", { ascending: false });
      if (e) throw e;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const code = d.code.trim().toUpperCase();
      const value = Number(d.value);
      if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error(tr("The code needs 3 or more letters or numbers, without spaces.", "يجب أن يتكون الرمز من 3 أحرف أو أرقام على الأقل دون مسافات."));
      if (!Number.isFinite(value) || value <= 0 || (d.kind === "percent" && value > 100)) throw new Error(tr("Enter a valid discount value.", "أدخل قيمة خصم صحيحة."));
      const values = {
        code, kind: d.kind, value, min_order: Math.max(0, Number(d.min_order) || 0),
        starts_at: d.starts ? `${d.starts}T00:00:00+04:00` : null, ends_at: d.ends ? `${d.ends}T23:59:59+04:00` : null,
        max_uses: d.max_uses.trim() ? Math.max(1, Math.round(Number(d.max_uses) || 1)) : null, is_active: d.is_active, note: d.note.trim(),
      };
      const result = d.id ? await supabase.from("discounts").update(values).eq("id", d.id) : await supabase.from("discounts").insert(values);
      if (result.error) throw new Error(result.error.code === "23505" ? tr("This code already exists.", "هذا الرمز موجود بالفعل.") : tr("The discount could not be saved.", "تعذر حفظ الخصم."));
    },
    onSuccess: async () => { toast.success(tr("Discount saved", "تم حفظ الخصم")); await refresh(); setDraft(null); },
    onError: (e) => setError(e.message),
  });
  const patch = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error: e } = await supabase.from("discounts").update({ is_active }).eq("id", id);
      if (e) throw e;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await supabase.from("discounts").delete().eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => { toast.success(tr("Deleted", "تم الحذف")); await refresh(); },
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError retry={() => void list.refetch()} />;
  const set = (p: Partial<Draft>) => draft && setDraft({ ...draft, ...p });

  return (
    <>
      <PageHeader
        title={tr("Discounts and promotions", "الخصومات والعروض")}
        hint={tr("Create codes customers type at checkout to get money off. For an offer on one product, set its “price before offer” in Products. For a promotion banner, use Website & settings.", "أنشئ رموزًا يكتبها العملاء عند إتمام الطلب للحصول على خصم. لعرض على منتج واحد، حدّد «السعر قبل العرض» من المنتجات. ولشريط ترويجي استخدم الموقع والإعدادات.")}
        actions={<Button onClick={() => { setError(""); setDraft({ id: null, code: "", kind: "percent", value: "", min_order: "", starts: "", ends: "", max_uses: "", is_active: true, note: "" }); }}><Plus /> {tr("Add discount code", "إضافة رمز خصم")}</Button>}
      />
      {list.data.length === 0 ? (
        <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">{tr("No discount codes yet.", "لا توجد رموز خصم بعد.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {list.data.map((d) => (
            <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
              <div className="min-w-0">
                <p className="font-medium"><span dir="ltr">{d.code}</span> — {d.kind === "percent" ? `${d.value}%` : money(d.value, lang)}</p>
                <p className="text-sm text-muted-foreground">
                  {tr(`Used ${d.used_count}${d.max_uses !== null ? ` of ${d.max_uses}` : ""} times`, `استُخدم ${d.used_count}${d.max_uses !== null ? ` من ${d.max_uses}` : ""} مرة`)}
                  {d.min_order > 0 && ` · ${tr(`min. order ${money(d.min_order, lang)}`, `الحد الأدنى ${money(d.min_order, lang)}`)}`}
                  {d.ends_at && ` · ${tr(`until ${dateOnly(d.ends_at, lang)}`, `حتى ${dateOnly(d.ends_at, lang)}`)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Switch checked={d.is_active} onCheckedChange={(v) => patch.mutate({ id: d.id, is_active: v })} aria-label={tr("Active", "مفعّل")} />
                <Button size="sm" variant="outline" onClick={() => { setError(""); setDraft({ id: d.id, code: d.code, kind: d.kind === "fixed" ? "fixed" : "percent", value: String(d.value), min_order: d.min_order > 0 ? String(d.min_order) : "", starts: toDay(d.starts_at), ends: toDay(d.ends_at), max_uses: d.max_uses === null ? "" : String(d.max_uses), is_active: d.is_active, note: d.note }); }}><Pencil /> {tr("Edit", "تعديل")}</Button>
                <Confirm
                  trigger={<Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={tr("Delete", "حذف")}><Trash2 /></Button>}
                  title={tr("Delete this discount code?", "حذف رمز الخصم هذا؟")}
                  text={tr("Customers will no longer be able to use it. Past orders keep their discount.", "لن يتمكن العملاء من استخدامه. الطلبات السابقة تحتفظ بخصمها.")}
                  confirmLabel={tr("Delete", "حذف")}
                  onConfirm={() => remove.mutate(d.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <Dialog open onOpenChange={(open) => { if (!open) setDraft(null); }}>
          <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{draft.id ? tr("Edit discount code", "تعديل رمز الخصم") : tr("Add discount code", "إضافة رمز خصم")}</DialogTitle>
              <DialogDescription>{tr("The discount applies to the products, not to the delivery fee.", "يُطبَّق الخصم على المنتجات وليس على رسوم التوصيل.")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <Field label={tr("Code", "الرمز")} dir="ltr" maxLength={40} placeholder="WELCOME10" value={draft.code} onChange={(v) => set({ code: v.toUpperCase() })} hint={tr("What the customer types at checkout.", "ما يكتبه العميل عند إتمام الطلب.")} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>{tr("Type", "النوع")}</Label>
                  <Select value={draft.kind} onValueChange={(v) => set({ kind: v === "fixed" ? "fixed" : "percent" })}>
                    <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">{tr("Percentage (%)", "نسبة مئوية (%)")}</SelectItem>
                      <SelectItem value="fixed">{tr("Fixed amount (AED)", "مبلغ ثابت (درهم)")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Field label={draft.kind === "percent" ? tr("Discount (%)", "الخصم (%)") : tr("Discount (AED)", "الخصم (درهم)")} type="number" dir="ltr" value={draft.value} onChange={(v) => set({ value: v })} />
                <Field label={tr("Minimum order (AED)", "الحد الأدنى للطلب (درهم)")} type="number" dir="ltr" value={draft.min_order} onChange={(v) => set({ min_order: v })} hint={tr("Optional.", "اختياري.")} />
                <Field label={tr("Maximum number of uses", "أقصى عدد للاستخدام")} type="number" dir="ltr" value={draft.max_uses} onChange={(v) => set({ max_uses: v })} hint={tr("Optional. Leave empty for no limit.", "اختياري. اتركه فارغًا لعدم التحديد.")} />
                <Field label={tr("Starts on", "يبدأ في")} type="date" dir="ltr" value={draft.starts} onChange={(v) => set({ starts: v })} hint={tr("Optional.", "اختياري.")} />
                <Field label={tr("Ends on", "ينتهي في")} type="date" dir="ltr" value={draft.ends} onChange={(v) => set({ ends: v })} hint={tr("Optional.", "اختياري.")} />
              </div>
              <Field label={tr("Private note", "ملاحظة خاصة")} value={draft.note} onChange={(v) => set({ note: v })} hint={tr("Only you see this, for example what the code is for.", "تظهر لك فقط، مثل الغرض من الرمز.")} />
              <label className="flex items-center gap-2 text-sm"><Switch checked={draft.is_active} onCheckedChange={(v) => set({ is_active: v })} /> {tr("Active", "مفعّل")}</label>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDraft(null)}>{tr("Cancel", "إلغاء")}</Button>
              <Button disabled={save.isPending} onClick={() => { setError(""); save.mutate(draft); }}>{tr("Save discount", "حفظ الخصم")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
