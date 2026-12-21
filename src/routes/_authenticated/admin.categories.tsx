import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { removeImage } from "@/lib/admin";
import { useLang } from "@/lib/i18n";
import { fillNames, slugify } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BiField, Confirm, Field, ImageField, Loading, LoadError, PageHeader } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/categories")({ component: Categories });

type Draft = { id: string | null; name_en: string; name_ar: string; description_en: string; description_ar: string; image_url: string | null; sort_order: string; is_active: boolean };

function Categories() {
  const { tr, pick } = useLang();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["admin"] }), queryClient.invalidateQueries({ queryKey: ["store"] })]);
  const list = useQuery({
    queryKey: ["admin", "categories"],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("categories").select("*").order("sort_order").order("id");
      if (e) throw e;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const names = fillNames(d.name_en, d.name_ar);
      if (!names) throw new Error(tr("Enter the category name in at least one language.", "أدخل اسم الفئة بلغة واحدة على الأقل."));
      const values = { ...names, description_en: d.description_en.trim(), description_ar: d.description_ar.trim(), image_url: d.image_url, sort_order: Math.round(Number(d.sort_order) || 0), is_active: d.is_active };
      const result = d.id ? await supabase.from("categories").update(values).eq("id", d.id) : await supabase.from("categories").insert({ ...values, slug: `${slugify(names.name_en)}-${crypto.randomUUID().slice(0, 4)}` });
      if (result.error) throw new Error(tr("The category could not be saved.", "تعذر حفظ الفئة."));
    },
    onSuccess: async () => { toast.success(tr("Category saved", "تم حفظ الفئة")); await refresh(); setDraft(null); },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: async (c: { id: string; image_url: string | null }) => {
      const { error: e } = await supabase.from("categories").delete().eq("id", c.id);
      if (e) throw e;
      await removeImage(c.image_url);
    },
    onSuccess: async () => { toast.success(tr("Deleted", "تم الحذف")); await refresh(); },
    onError: () => toast.error(tr("The category could not be deleted.", "تعذر حذف الفئة.")),
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError retry={() => void list.refetch()} />;
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });

  return (
    <>
      <PageHeader
        title={tr("Categories", "الفئات")}
        hint={tr("Categories group your products so customers find them easily, for example Chocolate Boxes and Trays.", "الفئات تجمع منتجاتك ليجدها العملاء بسهولة، مثل علب الشوكولاتة والصواني.")}
        actions={<Button onClick={() => { setError(""); setDraft({ id: null, name_en: "", name_ar: "", description_en: "", description_ar: "", image_url: null, sort_order: String(list.data.length + 1), is_active: true }); }}><Plus /> {tr("Add category", "إضافة فئة")}</Button>}
      />
      {list.data.length === 0 ? (
        <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">{tr("No categories yet.", "لا توجد فئات بعد.")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {list.data.map((c) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{pick(c, "name")}</p>
                <p className="text-xs text-muted-foreground">{c.is_active ? tr("Visible in the store", "ظاهرة في المتجر") : tr("Hidden", "مخفية")}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => { setError(""); setDraft({ id: c.id, name_en: c.name_en, name_ar: c.name_ar, description_en: c.description_en, description_ar: c.description_ar, image_url: c.image_url, sort_order: String(c.sort_order), is_active: c.is_active }); }}><Pencil /> {tr("Edit", "تعديل")}</Button>
                <Confirm
                  trigger={<Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={tr("Delete", "حذف")}><Trash2 /></Button>}
                  title={tr("Delete this category?", "حذف هذه الفئة؟")}
                  text={tr("Its products are kept but will have no category.", "تبقى منتجاتها لكنها تصبح بدون فئة.")}
                  confirmLabel={tr("Delete", "حذف")}
                  onConfirm={() => remove.mutate(c)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <Dialog open onOpenChange={(open) => { if (!open) setDraft(null); }}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{draft.id ? tr("Edit category", "تعديل الفئة") : tr("Add category", "إضافة فئة")}</DialogTitle>
              <DialogDescription>{tr("The name appears in the store menu and on the homepage. Only the name is needed, in one language; everything else is optional.", "يظهر الاسم في قائمة المتجر وفي الصفحة الرئيسية. المطلوب هو الاسم فقط بلغة واحدة، وكل ما عداه اختياري.")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <BiField label={tr("Name", "الاسم")} en={draft.name_en} ar={draft.name_ar} onEn={(v) => set({ name_en: v })} onAr={(v) => set({ name_ar: v })} />
              <BiField label={tr("Short description", "وصف قصير")} rows={2} en={draft.description_en} ar={draft.description_ar} onEn={(v) => set({ description_en: v })} onAr={(v) => set({ description_ar: v })} hint={tr("Optional.", "اختياري.")} />
              <ImageField label={tr("Picture (optional)", "صورة (اختياري)")} hint={tr("Shown on the homepage category card.", "تظهر في بطاقة الفئة في الصفحة الرئيسية.")} url={draft.image_url} folder="categories" onChange={(url) => set({ image_url: url })} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={tr("Order in the list", "الترتيب في القائمة")} type="number" dir="ltr" value={draft.sort_order} onChange={(v) => set({ sort_order: v })} hint={tr("Smaller numbers come first.", "الأرقام الأصغر تظهر أولًا.")} />
                <label className="flex items-center gap-2 pt-6 text-sm"><Switch checked={draft.is_active} onCheckedChange={(v) => set({ is_active: v })} /> {tr("Visible in the store", "ظاهرة في المتجر")}</label>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDraft(null)}>{tr("Cancel", "إلغاء")}</Button>
              <Button disabled={save.isPending} onClick={() => { setError(""); save.mutate(draft); }}>{tr("Save category", "حفظ الفئة")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
