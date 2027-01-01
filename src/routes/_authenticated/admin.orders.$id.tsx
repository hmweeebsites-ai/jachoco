import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { customerLogoLink, fetchOrder, fetchSettings } from "@/lib/admin";
import { useFlushNotifications } from "@/lib/admin-notifications";
import { useLang } from "@/lib/i18n";
import { dateTime, money } from "@/lib/format";
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, PAYMENT_STATUSES, PAYMENT_STATUS_LABEL, STATUS_LABEL, bi } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Loading, LoadError, Panel, StatusBadge } from "@/components/admin/ui";
import { InvoiceActions } from "@/components/InvoiceActions";
import { PaymentRecords } from "@/components/admin/PaymentRecords";

/** The usual next step for each status, offered as one button. */
const NEXT_STEP: Record<string, { to: string; en: string; ar: string; hintEn: string; hintAr: string }> = {
  new: { to: "confirmed", en: "Confirm order", ar: "تأكيد الطلب", hintEn: "New order. Check the details below, then confirm it.", hintAr: "طلب جديد. راجع التفاصيل أدناه ثم أكّده." },
  confirmed: { to: "preparing", en: "Start preparing", ar: "بدء التحضير", hintEn: "Confirmed. Press when you start making it.", hintAr: "مؤكد. اضغط عند بدء تحضيره." },
  preparing: { to: "out_for_delivery", en: "Send out for delivery", ar: "إرسال للتوصيل", hintEn: "Being prepared. Press when it leaves for delivery.", hintAr: "قيد التحضير. اضغط عند خروجه للتوصيل." },
  out_for_delivery: { to: "delivered", en: "Mark as delivered", ar: "تم التوصيل", hintEn: "On its way. Press when the customer has received it.", hintAr: "في الطريق. اضغط عند استلام العميل له." },
};

export const Route = createFileRoute("/_authenticated/admin/orders/$id")({ component: OrderDetails });

function OrderDetails() {
  const { id } = Route.useParams();
  const { tr, lang, pick, isAr } = useLang();
  const queryClient = useQueryClient();
  const order = useQuery({ queryKey: ["admin", "orders", "one", id], queryFn: () => fetchOrder(id) });
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: fetchSettings });
  const flush = useFlushNotifications();
  const [notes, setNotes] = useState("");
  const [askCancel, setAskCancel] = useState(false);
  useEffect(() => { if (order.data) setNotes(order.data.admin_notes); }, [order.data]);

  const update = useMutation({
    mutationFn: async (patch: { status?: string; payment_status?: string; payment_method?: string; admin_notes?: string }) => {
      const { error } = await supabase.from("orders").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: async (_result, patch) => {
      if (patch.status) flush();
      toast.success(tr("Saved", "تم الحفظ"));
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: () => toast.error(tr("The change was not saved. Check your internet connection and try again.", "لم يُحفظ التغيير. تحقق من اتصال الإنترنت وحاول مرة أخرى.")),
  });

  const Back = isAr ? ArrowRight : ArrowLeft;
  const back = <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"><Back className="size-4" /> {tr("All orders", "كل الطلبات")}</Link>;
  if (order.isPending || settings.isPending) return <Loading />;
  if (order.isError || settings.isError) return <LoadError retry={() => { void order.refetch(); void settings.refetch(); }} />;
  const o = order.data;
  if (!o) return <div>{back}<p className="mt-6 text-muted-foreground">{tr("This order does not exist.", "هذا الطلب غير موجود.")}</p></div>;
  const next = NEXT_STEP[o.status];
  const hasCustomerDetails = o.items.some((item) => item.logo_path || item.custom_note);
  const opt = (map: Parameters<typeof bi>[0], key: string) => tr(bi(map, key).en, bi(map, key).ar);

  return (
    <>
      {back}
      <div className="mt-3 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl text-primary">{tr("Order", "طلب")} <span dir="ltr">{o.order_number}</span></h1>
          <p className="mt-1 text-sm text-muted-foreground">{dateTime(o.created_at, lang)} · {tr("Invoice", "الفاتورة")} <span dir="ltr">{o.invoice_number}</span></p>
        </div>
        <div className="flex gap-2"><StatusBadge kind="order" value={o.status} /><StatusBadge kind="payment" value={o.payment_status} /></div>
      </div>

      <section className="mb-6 rounded-md border border-gold bg-gold/15 p-5" aria-label={tr("Next step", "الخطوة التالية")}>
        <p className="font-medium text-primary">
          {next ? tr(next.hintEn, next.hintAr) : o.status === "delivered" ? tr("Delivered. This order is complete.", "تم التوصيل. هذا الطلب مكتمل.") : tr("This order is cancelled. Its products are back in stock.", "هذا الطلب ملغي. عادت منتجاته إلى المخزون.")}
        </p>
        {o.payment_method === "online" && o.payment_status === "unpaid" && o.status !== "cancelled" && <p className="mt-1 text-sm font-medium text-destructive">{tr("Not paid yet: the customer has not completed the card payment. Wait for the payment before preparing this order.", "غير مدفوع بعد: لم يُكمل العميل الدفع بالبطاقة. انتظر الدفع قبل تحضير هذا الطلب.")}</p>}
        {hasCustomerDetails && <p className="mt-1 text-sm font-medium">{tr("The customer added an image or instructions: see Products below.", "أضاف العميل صورة أو تعليمات: انظر قسم المنتجات أدناه.")}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {next && <Button disabled={update.isPending} onClick={() => update.mutate({ status: next.to })}><Check /> {tr(next.en, next.ar)}</Button>}
          {o.payment_status === "unpaid" && o.status !== "cancelled" && <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate({ payment_status: "paid" })}>{tr("Mark as paid", "تحديد كمدفوع")}</Button>}
          {o.status === "cancelled" && <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate({ status: "new" })}>{tr("Reopen order", "إعادة فتح الطلب")}</Button>}
          {o.status !== "cancelled" && o.status !== "delivered" && <Button variant="ghost" className="text-destructive" disabled={update.isPending} onClick={() => setAskCancel(true)}>{tr("Cancel order", "إلغاء الطلب")}</Button>}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{tr("The customer sees each change on their order page straight away.", "يرى العميل كل تغيير في صفحة طلبه فورًا.")}</p>
      </section>

      <AlertDialog open={askCancel} onOpenChange={setAskCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Cancel this order?", "إلغاء هذا الطلب؟")}</AlertDialogTitle>
            <AlertDialogDescription>{tr("The customer is told it was cancelled and its products go back into stock. You can reopen it later.", "يُبلَّغ العميل بالإلغاء وتعود منتجاته إلى المخزون. يمكنك إعادة فتحه لاحقًا.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("Keep the order", "إبقاء الطلب")}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => update.mutate({ status: "cancelled" })}>{tr("Cancel order", "إلغاء الطلب")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title={tr("Invoice", "الفاتورة")} hint={tr("View, download or print the PDF invoice for this order. It always shows the current payment status.", "اعرض أو حمّل أو اطبع فاتورة PDF لهذا الطلب. تُظهر دائمًا حالة الدفع الحالية.")}>
            <InvoiceActions order={o} settings={settings.data} admin />
          </Panel>

          <Panel title={tr("Products", "المنتجات")}>
            <ul className="divide-y divide-border">
              {o.items.map((item, i) => (
                <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-4 py-3">
                  <div className="h-14 w-14 overflow-hidden rounded-md border border-border bg-secondary">{item.image_url && <img src={item.image_url} alt="" className="h-full w-full object-cover" />}</div>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{pick(item, "name")}</p>
                    <p className="text-sm text-muted-foreground">{[pick(item, "options"), `${money(item.unit_price, lang)} × ${item.quantity}`].filter(Boolean).join(" · ")}</p>
                    {item.logo_path && <p className="mt-1 inline-block rounded-sm bg-gold/30 px-2 py-0.5 text-xs font-medium text-burgundy-deep">{tr("Custom Tray", "صينية مخصصة")}</p>}
                    {item.custom_note && (
                      <p className="mt-2 rounded-md bg-accent px-3 py-2 text-sm whitespace-pre-line break-words"><span className="font-medium">{tr("Special requests", "طلبات خاصة")}:</span> {item.custom_note}</p>
                    )}
                    {item.logo_path && <CustomerLogo path={item.logo_path} />}
                  </div>
                  <span className="font-medium">{money(item.line_total, lang)}</span>
                </li>
              ))}
            </ul>
            <dl className="ms-auto mt-4 max-w-xs space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Subtotal", "المجموع الفرعي")}</dt><dd>{money(o.subtotal, lang)}</dd></div>
              {o.discount_amount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Discount", "الخصم")} {o.discount_code && <span dir="ltr">({o.discount_code})</span>}</dt><dd>−{money(o.discount_amount, lang)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Delivery fee", "رسوم التوصيل")}</dt><dd>{money(o.delivery_fee, lang)}</dd></div>
              <div className="flex justify-between border-t border-border pt-2 text-lg font-medium text-primary"><dt>{tr("Total", "الإجمالي")}</dt><dd>{money(o.total, lang)}</dd></div>
            </dl>
          </Panel>

          <Panel title={tr("Customer and delivery", "العميل والتوصيل")}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">{tr("Name", "الاسم")}</dt><dd className="font-medium">{o.customer_name}</dd></div>
              <div><dt className="text-muted-foreground">{tr("Phone", "الهاتف")}</dt><dd><a href={`tel:${o.customer_phone.replace(/\s/g, "")}`} className="text-primary underline-offset-4 hover:underline" dir="ltr">{o.customer_phone}</a></dd></div>
              {o.customer_email && <div><dt className="text-muted-foreground">{tr("Email", "البريد الإلكتروني")}</dt><dd><a href={`mailto:${o.customer_email}`} className="text-primary underline-offset-4 hover:underline">{o.customer_email}</a></dd></div>}
              <div><dt className="text-muted-foreground">{tr("City / emirate", "المدينة / الإمارة")}</dt><dd>{pick(o, "zone_name") || "—"}</dd></div>
              <div><dt className="text-muted-foreground">{tr("Area", "المنطقة")}</dt><dd>{o.area || "—"}</dd></div>
              <div><dt className="text-muted-foreground">{tr("Villa number", "رقم الفيلا")}</dt><dd>{o.villa_number || "—"}</dd></div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">{tr("Delivery location", "موقع التوصيل")}</dt>
                <dd>
                  {/^https?:\/\//i.test(o.location_url) ? (
                    <a href={o.location_url} target="_blank" rel="noreferrer" className="break-all text-primary underline-offset-4 hover:underline" dir="ltr">{o.location_url}</a>
                  ) : "—"}
                </dd>
              </div>
              {o.address && <div className="sm:col-span-2"><dt className="text-muted-foreground">{tr("Street, landmark or directions", "الشارع أو علامة مميزة أو إرشادات")}</dt><dd className="whitespace-pre-line">{o.address}</dd></div>}
              {o.notes && <div className="sm:col-span-2"><dt className="text-muted-foreground">{tr("Customer's notes", "ملاحظات العميل")}</dt><dd className="whitespace-pre-line">{o.notes}</dd></div>}
            </dl>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title={tr("Order status", "حالة الطلب")} hint={tr("Usually the button at the top is enough. Choose here only to set a different status.", "غالبًا يكفي الزر في الأعلى. اختر من هنا فقط لتحديد حالة مختلفة.")}>
            <Select value={o.status} onValueChange={(v) => (v === "cancelled" ? setAskCancel(true) : update.mutate({ status: v }))}>
              <SelectTrigger className="bg-background" aria-label={tr("Order status", "حالة الطلب")}><SelectValue /></SelectTrigger>
              <SelectContent>{ORDER_STATUSES.map((s) => <SelectItem key={s} value={s}>{opt(STATUS_LABEL, s)}</SelectItem>)}</SelectContent>
            </Select>
          </Panel>
          <Panel title={tr("Payment", "الدفع")} hint={tr("Record how the customer paid and whether the money was received. This appears on the invoice.", "سجّل طريقة دفع العميل وهل تم استلام المبلغ. يظهر ذلك في الفاتورة.")}>
            <PaymentRecords orderId={id} token={o.public_token} online={o.payment_method === "online"} />
            <div className="space-y-4">
              <div>
                <Label>{tr("Payment method", "طريقة الدفع")}</Label>
                <Select value={o.payment_method} onValueChange={(v) => update.mutate({ payment_method: v })}>
                  <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_METHODS.map((s) => <SelectItem key={s} value={s}>{opt(PAYMENT_METHOD_LABEL, s)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>{tr("Payment status", "حالة الدفع")}</Label>
                <Select value={o.payment_status} onValueChange={(v) => update.mutate({ payment_status: v })}>
                  <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{opt(PAYMENT_STATUS_LABEL, s)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </Panel>
          <Panel title={tr("Private notes", "ملاحظات خاصة")} hint={tr("Only you can see these. They are not shown to the customer or on the invoice.", "تظهر لك فقط. لا تظهر للعميل ولا في الفاتورة.")}>
            <Textarea rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="bg-background" aria-label={tr("Private notes", "ملاحظات خاصة")} />
            <Button className="mt-3" disabled={update.isPending || notes === o.admin_notes} onClick={() => update.mutate({ admin_notes: notes })}>{tr("Save notes", "حفظ الملاحظات")}</Button>
          </Panel>
          <a href={`/order/${o.public_token}`} target="_blank" rel="noreferrer" className="inline-block text-sm text-primary underline-offset-4 hover:underline">{tr("Open the customer's order page", "فتح صفحة الطلب الخاصة بالعميل")}</a>
        </div>
      </div>
    </>
  );
}

/** The logo or image a customer uploaded with a custom tray. The link is made only when the admin asks for it. */
function CustomerLogo({ path }: { path: string }) {
  const { tr } = useLang();
  const link = useQuery({ queryKey: ["admin", "customer-logo", path], queryFn: () => customerLogoLink(path), staleTime: 30 * 60_000 });
  const isImage = !path.endsWith(".pdf");
  const name = tr("Customer's image", "صورة العميل");
  if (link.isPending) return <p className="mt-2 text-sm text-muted-foreground">{tr("Loading the customer's image…", "جارٍ تحميل صورة العميل…")}</p>;
  if (link.isError) {
    return (
      <p className="mt-2 text-sm text-destructive">
        {tr("The customer's image could not be opened.", "تعذر فتح صورة العميل.")}{" "}
        <button type="button" className="underline underline-offset-4" onClick={() => void link.refetch()}>{tr("Try again", "حاول مرة أخرى")}</button>
      </p>
    );
  }
  return (
    <div className="mt-2">
      <p className="text-sm font-medium">{name}</p>
      {isImage && (
        <a href={link.data} target="_blank" rel="noreferrer" className="mt-1 block w-fit max-w-full">
          <img src={link.data} alt={name} className="h-40 w-40 max-w-full rounded-md border border-border bg-white object-contain p-1" />
        </a>
      )}
      <a href={link.data} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
        <Paperclip className="size-4" /> {tr("Open full size", "فتح بالحجم الكامل")}
      </a>
    </div>
  );
}
