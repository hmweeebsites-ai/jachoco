import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { fillNames, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BiField, Confirm, Field, Loading, LoadError, PageHeader } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/delivery")({ component: Delivery });

type Draft = { id: string | null; name_en: string; name_ar: string; fee: string; free_over: string; sort_order: string; is_active: boolean };

function Delivery() {
  const { tr, pick, lang } = useLang();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["admin"] }), queryClient.invalidateQueries({ queryKey: ["store"] })]);
  const list = useQuery({
    queryKey: ["admin", "zones"],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("delivery_zones").select("*").order("sort_order").order("id");
      if (e) throw e;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const names = fillNames(d.name_en, d.name_ar);
      if (!names) throw new Error(tr("Enter the area name in at least one language.", "أدخل اسم المنطقة بلغة واحدة على الأقل."));
      const values = { ...names, fee: Math.max(0, Number(d.fee) || 0), free_over: d.free_over.trim() ? Math.max(0, Number(d.free_over) || 0) : null, sort_order: Math.round(Number(d.sort_order) || 0), is_active: d.is_active };
      const result = d.id ? await supabase.from("delivery_zones").update(values).eq("id", d.id) : await supabase.from("delivery_zones").insert(values);
      if (result.error) throw new Error(tr("The area could not be saved.", "تعذر حفظ المنطقة."));
    },
    onSuccess: async () => { toast.success(tr("Delivery area saved", "تم حفظ منطقة التوصيل")); await refresh(); setDraft(null); },
    onError: (e) => setError(e.message),
  });
  const patch = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error: e } = await supabase.from("delivery_zones").update({ is_active }).eq("id", id);
      if (e) throw e;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await supabase.from("delivery_zones").delete().eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => { toast.success(tr("Deleted", "تم الحذف")); await refresh(); },
    onError: () => toast.error(tr("The area could not be deleted.", "تعذر حذف المنطقة.")),
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError retry={() => void list.refetch()} />;
  const set = (p: Partial<Draft>) => draft && setDraft({ ...draft, ...p });

  return (
    <>
      <PageHeader
        title={tr("Delivery", "التوصيل")}
        hint={tr("The areas you deliver to and what each one costs. Customers choose their area at checkout and the fee is added to their order. Switch an area off to stop delivering there.", "المناطق التي توصّل إليها ورسوم كل منطقة. يختار العميل منطقته عند إتمام الطلب وتُضاف الرسوم إلى طلبه. أوقف المنطقة لإيقاف التوصيل إليها.")}
        actions={<Button onClick={() => { setError(""); setDraft({ id: null, name_en: "", name_ar: "", fee: "0", free_over: "", sort_order: String(list.data.length + 1), is_active: true }); }}><Plus /> {tr("Add area", "إضافة منطقة")}</Button>}
      />
      {list.data.length === 0 ? (
        <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">{tr("No delivery areas. Customers can order without choosing an area and no delivery fee is added.", "لا توجد مناطق توصيل. يمكن للعملاء الطلب دون اختيار منطقة ولا تُضاف رسوم توصيل.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {list.data.map((z) => (
            <li key={z.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{pick(z, "name")}</p>
                <p className="text-sm text-muted-foreground">
                  {z.fee > 0 ? money(z.fee, lang) : tr("Free delivery", "توصيل مجاني")}
                  {z.free_over !== null && z.fee > 0 && ` · ${tr(`free over ${money(z.free_over, lang)}`, `مجاني فوق ${money(z.free_over, lang)}`)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Switch checked={z.is_active} onCheckedChange={(v) => patch.mutate({ id: z.id, is_active: v })} aria-label={tr("Deliver to this area", "التوصيل إلى هذه المنطقة")} />
                <Button size="sm" variant="outline" onClick={() => { setError(""); setDraft({ id: z.id, name_en: z.name_en, name_ar: z.name_ar, fee: String(z.fee), free_over: z.free_over === null ? "" : String(z.free_over), sort_order: String(z.sort_order), is_active: z.is_active }); }}><Pencil /> {tr("Edit", "تعديل")}</Button>
                <Confirm
                  trigger={<Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={tr("Delete", "حذف")}><Trash2 /></Button>}
                  title={tr("Delete this delivery area?", "حذف منطقة التوصيل هذه؟")}
                  text={tr("Customers will no longer be able to choose it. Past orders are not changed.", "لن يتمكن العملاء من اختيارها. الطلبات السابقة لا تتغير.")}
                  confirmLabel={tr("Delete", "حذف")}
                  onConfirm={() => remove.mutate(z.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <Dialog open onOpenChange={(open) => { if (!open) setDraft(null); }}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>{draft.id ? tr("Edit delivery area", "تعديل منطقة التوصيل") : tr("Add delivery area", "إضافة منطقة توصيل")}</DialogTitle>
              <DialogDescription>{tr("Only the name is needed, in one language. Leave the fee empty or 0 for free delivery.", "المطلوب هو الاسم فقط بلغة واحدة. اترك الرسوم فارغة أو 0 للتوصيل المجاني.")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <BiField label={tr("Area name", "اسم المنطقة")} en={draft.name_en} ar={draft.name_ar} onEn={(v) => set({ name_en: v })} onAr={(v) => set({ name_ar: v })} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={tr("Delivery fee (AED)", "رسوم التوصيل (درهم)")} type="number" dir="ltr" value={draft.fee} onChange={(v) => set({ fee: v })} />
                <Field label={tr("Free delivery from (AED)", "توصيل مجاني ابتداءً من (درهم)")} type="number" dir="ltr" value={draft.free_over} onChange={(v) => set({ free_over: v })} hint={tr("Optional. Orders of this amount or more get free delivery.", "اختياري. الطلبات بهذا المبلغ أو أكثر توصيلها مجاني.")} />
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDraft(null)}>{tr("Cancel", "إلغاء")}</Button>
              <Button disabled={save.isPending} onClick={() => { setError(""); save.mutate(draft); }}>{tr("Save area", "حفظ المنطقة")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
