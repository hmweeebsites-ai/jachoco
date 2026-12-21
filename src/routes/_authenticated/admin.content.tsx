import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchSettings, saveSettings } from "@/lib/admin";
import { MIN_PASSWORD_LENGTH } from "@/lib/owner";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BiField, Field, ImageField, Loading, LoadError, PageHeader, Panel } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/content")({ component: Content });

function Content() {
  const { tr } = useLang();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: fetchSettings });
  const [s, setS] = useState<SiteSettings | null>(null);
  useEffect(() => { if (settings.data) setS(settings.data); }, [settings.data]);

  const save = useMutation({
    mutationFn: (next: SiteSettings) => saveSettings(next),
    onSuccess: async () => {
      toast.success(tr("Saved. The store is updated.", "تم الحفظ. تم تحديث المتجر."));
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["admin", "settings"] }), queryClient.invalidateQueries({ queryKey: ["store"] })]);
    },
    onError: () => toast.error(tr("The changes could not be saved.", "تعذر حفظ التغييرات.")),
  });

  if (settings.isPending || !s) return settings.isError ? <LoadError retry={() => void settings.refetch()} /> : <Loading />;
  const set = <K extends keyof SiteSettings>(key: K, patch: Partial<SiteSettings[K]> & object) => setS({ ...s, [key]: { ...(s[key] as object), ...patch } });
  // Pictures are saved straight away so an uploaded file is never left unused.
  const setImage = (next: SiteSettings) => { setS(next); save.mutate(next); };
  const SaveButton = () => (
    <Button className="mt-5" disabled={save.isPending} onClick={() => save.mutate(s)}>{save.isPending && <Loader2 className="animate-spin" />} {tr("Save changes", "حفظ التغييرات")}</Button>
  );

  return (
    <>
      <PageHeader title={tr("Website & settings", "الموقع والإعدادات")} hint={tr("Change the logo, homepage text and pictures, promotions, contact details and how customers pay. Press “Save changes” in a section to publish it to the store.", "غيّر الشعار ونصوص وصور الصفحة الرئيسية والعروض وبيانات التواصل وطريقة الدفع. اضغط «حفظ التغييرات» في أي قسم لنشره في المتجر.")} />
      <div className="space-y-6">
        <Panel title={tr("Logo", "الشعار")} hint={tr("Shown at the top of the store and on invoices. Delete it to go back to the original JA Chocolicious logo.", "يظهر أعلى المتجر وفي الفواتير. احذفه للعودة إلى شعار JA Chocolicious الأصلي.")}>
          <ImageField label={tr("Website logo", "شعار الموقع")} hint={tr("Best: a PNG with a transparent background.", "الأفضل: صورة PNG بخلفية شفافة.")} url={s.logo_url} folder="brand" onChange={(url) => setImage({ ...s, logo_url: url })} />
        </Panel>

        <Panel title={tr("Announcement bar", "شريط الإعلان")} hint={tr("A thin bar at the very top of every page, for example for a holiday offer.", "شريط رفيع أعلى كل صفحة، مثلًا لعرض موسمي.")}>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.announcement.active} onCheckedChange={(v) => set("announcement", { active: v })} /> {tr("Show the announcement bar", "إظهار شريط الإعلان")}</label>
            <BiField label={tr("Text", "النص")} en={s.announcement.en} ar={s.announcement.ar} onEn={(v) => set("announcement", { en: v })} onAr={(v) => set("announcement", { ar: v })} />
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("Homepage banner", "بانر الصفحة الرئيسية")} hint={tr("The first thing visitors see: a small line, a large title, a short text and a picture.", "أول ما يراه الزائر: سطر صغير، عنوان كبير، نص قصير وصورة.")}>
          <div className="space-y-4">
            <BiField label={tr("Small line above the title", "سطر صغير فوق العنوان")} en={s.hero.eyebrow_en} ar={s.hero.eyebrow_ar} onEn={(v) => set("hero", { eyebrow_en: v })} onAr={(v) => set("hero", { eyebrow_ar: v })} />
            <BiField label={tr("Title", "العنوان")} en={s.hero.title_en} ar={s.hero.title_ar} onEn={(v) => set("hero", { title_en: v })} onAr={(v) => set("hero", { title_ar: v })} />
            <BiField label={tr("Text", "النص")} rows={3} en={s.hero.text_en} ar={s.hero.text_ar} onEn={(v) => set("hero", { text_en: v })} onAr={(v) => set("hero", { text_ar: v })} />
            <ImageField label={tr("Banner picture", "صورة البانر")} url={s.hero.image_url} folder="home" onChange={(url) => setImage({ ...s, hero: { ...s.hero, image_url: url } })} />
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("Promotion section", "قسم العرض الترويجي")} hint={tr("A green banner on the homepage for a special offer. Switch it off when the offer ends.", "بانر أخضر في الصفحة الرئيسية لعرض خاص. أوقفه عند انتهاء العرض.")}>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.promo.active} onCheckedChange={(v) => set("promo", { active: v })} /> {tr("Show the promotion section", "إظهار قسم العرض")}</label>
            <BiField label={tr("Title", "العنوان")} en={s.promo.title_en} ar={s.promo.title_ar} onEn={(v) => set("promo", { title_en: v })} onAr={(v) => set("promo", { title_ar: v })} />
            <BiField label={tr("Text", "النص")} rows={2} en={s.promo.text_en} ar={s.promo.text_ar} onEn={(v) => set("promo", { text_en: v })} onAr={(v) => set("promo", { text_ar: v })} />
            <ImageField label={tr("Picture (optional)", "صورة (اختياري)")} url={s.promo.image_url} folder="home" onChange={(url) => setImage({ ...s, promo: { ...s.promo, image_url: url } })} />
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("Our story section", "قسم حكايتنا")} hint={tr("The burgundy section at the bottom of the homepage.", "القسم العنابي أسفل الصفحة الرئيسية.")}>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.story.active} onCheckedChange={(v) => set("story", { active: v })} /> {tr("Show this section", "إظهار هذا القسم")}</label>
            <BiField label={tr("Title", "العنوان")} en={s.story.title_en} ar={s.story.title_ar} onEn={(v) => set("story", { title_en: v })} onAr={(v) => set("story", { title_ar: v })} />
            <BiField label={tr("Text", "النص")} rows={4} en={s.story.text_en} ar={s.story.text_ar} onEn={(v) => set("story", { text_en: v })} onAr={(v) => set("story", { text_ar: v })} />
            <ImageField label={tr("Picture", "الصورة")} url={s.story.image_url} folder="home" onChange={(url) => setImage({ ...s, story: { ...s.story, image_url: url } })} />
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("Contact details", "بيانات التواصل")} hint={tr("Shown at the bottom of the store and on invoices. Empty fields are not shown.", "تظهر أسفل المتجر وفي الفواتير. الحقول الفارغة لا تظهر.")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tr("Phone", "الهاتف")} dir="ltr" maxLength={30} value={s.contact.phone} onChange={(v) => set("contact", { phone: v })} />
            <Field label={tr("Email", "البريد الإلكتروني")} dir="ltr" value={s.contact.email} onChange={(v) => set("contact", { email: v })} />
            <Field label={tr("WhatsApp number", "رقم واتساب")} hint={tr("With the country code, for example +971 5X XXX XXXX. Shows the floating WhatsApp button on the store.", "مع رمز الدولة، مثل ‎+971 5X XXX XXXX‏. يُظهر زر واتساب العائم في المتجر.")} dir="ltr" maxLength={30} value={s.contact.whatsapp} onChange={(v) => set("contact", { whatsapp: v })} />
            <Field label={tr("Instagram link", "رابط إنستغرام")} dir="ltr" maxLength={300} value={s.contact.instagram} onChange={(v) => set("contact", { instagram: v })} />
            <Field label={tr("TikTok link", "رابط تيك توك")} dir="ltr" maxLength={300} value={s.contact.tiktok} onChange={(v) => set("contact", { tiktok: v })} />
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("How customers pay", "طريقة دفع العملاء")} hint={tr("Online card payment is not connected yet. Until it is, choose what customers see at checkout. With both switched off, the checkout says you will contact the customer to arrange payment. Orders always start as unpaid and you mark them paid yourself.", "الدفع الإلكتروني بالبطاقة غير مفعّل بعد. إلى ذلك الحين اختر ما يراه العميل عند إتمام الطلب. عند إيقاف الخيارين يُخبَر العميل بأنكم ستتواصلون معه لترتيب الدفع. تبدأ الطلبات دائمًا كغير مدفوعة وتحددها أنت كمدفوعة.")}>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.payment.cod} onCheckedChange={(v) => set("payment", { cod: v })} /> {tr("Offer cash on delivery", "إتاحة الدفع نقدًا عند الاستلام")}</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.payment.bank_transfer} onCheckedChange={(v) => set("payment", { bank_transfer: v })} /> {tr("Offer bank transfer", "إتاحة التحويل البنكي")}</label>
            {s.payment.bank_transfer && (
              <BiField label={tr("Bank details shown to the customer", "بيانات البنك التي تظهر للعميل")} rows={3} en={s.payment.bank_details_en} ar={s.payment.bank_details_ar} onEn={(v) => set("payment", { bank_details_en: v })} onAr={(v) => set("payment", { bank_details_ar: v })} />
            )}
          </div>
          <SaveButton />
        </Panel>

        <Panel title={tr("Invoice message", "رسالة الفاتورة")} hint={tr("A short thank-you line printed at the bottom of every invoice.", "سطر شكر قصير يُطبع أسفل كل فاتورة.")}>
          <BiField label={tr("Message", "الرسالة")} en={s.invoice.note_en} ar={s.invoice.note_ar} onEn={(v) => set("invoice", { note_en: v })} onAr={(v) => set("invoice", { note_ar: v })} />
          <SaveButton />
        </Panel>

        <PasswordPanel />
      </div>
    </>
  );
}

function PasswordPanel() {
  const { tr } = useLang();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (next.length < MIN_PASSWORD_LENGTH) return setError(tr(`Use at least ${MIN_PASSWORD_LENGTH} characters.`, `استخدم ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`));
    setBusy(true);
    const { error: e2 } = await supabase.auth.updateUser({ password: next, current_password: current });
    setBusy(false);
    if (e2) return setError(tr("The password was not changed. Check your current password.", "لم تتغير كلمة المرور. تحقق من كلمة المرور الحالية."));
    setCurrent("");
    setNext("");
    toast.success(tr("Password changed", "تم تغيير كلمة المرور"));
  }

  return (
    <Panel title={tr("Admin password", "كلمة مرور الإدارة")} hint={tr("Change the password you use to open this dashboard. Keep it somewhere safe: it cannot be recovered by email.", "غيّر كلمة المرور التي تفتح بها لوحة الإدارة. احتفظ بها في مكان آمن: لا يمكن استعادتها بالبريد الإلكتروني.")}>
      <form onSubmit={onSubmit} className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Field label={tr("Current password", "كلمة المرور الحالية")} type="password" dir="ltr" maxLength={72} value={current} onChange={setCurrent} />
        <Field label={tr("New password", "كلمة المرور الجديدة")} type="password" dir="ltr" maxLength={72} value={next} onChange={setNext} />
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
        <div className="sm:col-span-2"><Button type="submit" disabled={busy || !current || !next}>{tr("Change password", "تغيير كلمة المرور")}</Button></div>
      </form>
    </Panel>
  );
}
