import { useEffect } from "react";
import { createFileRoute, Link, notFound, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { forgetPending } from "@/lib/pending-order";
import { CheckCircle2, CreditCard } from "lucide-react";
import { storeQuery } from "@/lib/store.queries";
import { getOrder } from "@/lib/store.functions";
import { useLang } from "@/lib/i18n";
import { money, dateTime } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, STATUS_LABEL, bi } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { StoreLayout, Ornament } from "@/components/store/StoreLayout";
import { InvoiceActions } from "@/components/InvoiceActions";
import { BEAR_URL } from "@/components/store/Mascot";
import { bankTransferText, whatsappLink } from "@/lib/settings";
import { OrderUpdates } from "@/components/store/OrderUpdates";
import { OrderPayment } from "@/components/store/OrderPayment";

export const Route = createFileRoute("/order/$token")({
  validateSearch: (search: Record<string, unknown>): { pay?: string } => (typeof search["pay"] === "string" ? { pay: search["pay"].slice(0, 20) } : {}),
  loader: async ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.token)) throw notFound();
    const [result] = await Promise.all([getOrder({ data: { token: params.token } }), context.queryClient.ensureQueryData(storeQuery)]);
    if (!result) throw notFound();
    return result;
  },
  head: () => ({
    meta: [
      { title: "Your order — JA Chocolicious" },
      { name: "description", content: "Your JA Chocolicious order confirmation and invoice." },
      { property: "og:title", content: "Your order — JA Chocolicious" },
      { property: "og:description", content: "Order confirmation and invoice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  notFoundComponent: OrderNotFound,
  errorComponent: OrderError,
  component: OrderPage,
});

function OrderNotFound() {
  const { tr } = useLang();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <h1 className="text-3xl text-primary">{tr("We could not find this order", "لم نتمكن من العثور على هذا الطلب")}</h1>
      <Button asChild><Link to="/">{tr("Back to the store", "العودة إلى المتجر")}</Link></Button>
    </div>
  );
}

function OrderError({ reset }: ErrorComponentProps) {
  const { tr } = useLang();
  const router = useRouter();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <h1 className="text-3xl text-primary">{tr("Your order could not be loaded", "تعذر تحميل طلبك")}</h1>
      <Button onClick={() => { void router.invalidate(); reset(); }}>{tr("Try again", "حاول مرة أخرى")}</Button>
    </div>
  );
}

function OrderPage() {
  const { order, settings, pushOffered } = Route.useLoaderData();
  const { tr, lang, pick } = useLang();
  const { pay } = Route.useSearch();
  const online = order.payment_method === "online";
  const paid = order.payment_status === "paid";
  const awaitingCard = online && order.payment_status === "unpaid" && order.status !== "cancelled";
  const bank = bankTransferText(settings.payment, lang);
  const settled = paid || order.status === "cancelled";
  useEffect(() => {
    if (settled) forgetPending(order.public_token);
  }, [settled, order.public_token]);
  const t = (map: Parameters<typeof bi>[0], key: string) => { const l = bi(map, key); return tr(l.en, l.ar); };

  return (
    <StoreLayout>
      <section className="mx-auto max-w-3xl px-4 py-12">
        <div className="text-center">
          <img src={BEAR_URL} alt="" width={446} height={480} className="aj-bear mx-auto mb-4 h-28 w-auto" />
          {awaitingCard ? <CreditCard className="mx-auto size-12 text-primary" /> : <CheckCircle2 className="mx-auto size-12 text-forest" />}
          <h1 className="mt-4 text-4xl text-primary">{awaitingCard ? tr("Your order is waiting for payment", "طلبكم بانتظار الدفع") : tr("Thank you for your order", "شكرًا لطلبكم")}</h1>
          <Ornament className="mt-4" />
          <p className="mt-4 text-muted-foreground">
            {awaitingCard
              ? tr("Your order is saved. It is confirmed once your card payment is received.", "تم حفظ طلبكم. يُؤكَّد عند استلام الدفع بالبطاقة.")
              : online && paid
              ? tr("We have received your order and your payment.", "استلمنا طلبكم ودفعتكم.")
              : order.payment_method === "bank_transfer" && order.payment_status === "unpaid"
              ? tr("We have received your order. Please complete the bank transfer below to confirm it.", "استلمنا طلبكم. يرجى إتمام التحويل البنكي أدناه لتأكيده.")
              : tr("We have received your order.", "استلمنا طلبكم.")}
          </p>
        </div>

        {online && (awaitingCard || paid) && <OrderPayment token={order.public_token} total={order.total} paid={paid} hint={pay} orderNumber={order.order_number} whatsapp={whatsappLink(settings.contact.whatsapp)} />}

        <OrderUpdates token={order.public_token} status={order.status} pushOffered={pushOffered} />

        <div className="mt-6 rounded-md border border-border bg-card p-6 sm:p-8">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">{tr("Order number", "رقم الطلب")}</dt><dd className="text-lg font-medium text-primary" dir="ltr">{order.order_number}</dd></div>
            <div><dt className="text-muted-foreground">{tr("Date", "التاريخ")}</dt><dd>{dateTime(order.created_at, lang)}</dd></div>
            <div><dt className="text-muted-foreground">{tr("Order status", "حالة الطلب")}</dt><dd className="font-medium">{t(STATUS_LABEL, order.status)}</dd></div>
            <div>
              <dt className="text-muted-foreground">{tr("Payment", "الدفع")}</dt>
              <dd className="font-medium">{t(PAYMENT_METHOD_LABEL, order.payment_method)} — {t(PAYMENT_STATUS_LABEL, order.payment_status)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">{tr("Delivery to", "التوصيل إلى")}</dt>
              <dd>{order.customer_name} · <span dir="ltr">{order.customer_phone}</span></dd>
              <dd className="whitespace-pre-line">
                {[pick(order, "zone_name"), order.area, order.villa_number && `${tr("Villa", "فيلا")} ${order.villa_number}`, order.address].filter(Boolean).join(lang === "ar" ? "، " : ", ")}
              </dd>
              {/^https?:\/\//i.test(order.location_url) && (
                <dd><a href={order.location_url} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">{tr("Open delivery location", "فتح موقع التوصيل")}</a></dd>
              )}
            </div>
          </dl>
          {order.payment_method === "bank_transfer" && order.payment_status === "unpaid" && (
            <div className="mt-5 rounded-md bg-accent p-4 text-sm">
              <p className="font-medium">{tr("How to pay — bank transfer", "طريقة الدفع — تحويل بنكي")}</p>
              {bank.instructions && <p className="mt-1 whitespace-pre-line">{bank.instructions}</p>}
              <p className="mt-3">{tr("Amount to transfer:", "المبلغ المطلوب تحويله:")} <span className="font-medium text-primary">{money(order.total, lang)}</span></p>
              <p className="mt-3 font-medium">{tr("Bank account details", "بيانات الحساب البنكي")}</p>
              <p className="mt-1 whitespace-pre-line" dir="auto">{bank.details}</p>
            </div>
          )}

          <ul className="mt-6 divide-y divide-border border-y border-border">
            {order.items.map((item, i) => (
              <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 py-4">
                <div className="h-16 w-16 overflow-hidden rounded-md border border-border/70 bg-secondary">
                  {item.image_url && <img src={item.image_url} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-lg">{pick(item, "name")}</p>
                  <p className="text-sm text-muted-foreground">{[pick(item, "options"), `${money(item.unit_price, lang)} × ${item.quantity}`].filter(Boolean).join(" · ")}</p>
                  {item.logo_path && <p className="text-sm text-forest">{tr("Custom Tray — your logo is attached", "صينية مخصصة — شعارك مرفق")}</p>}
                  {item.custom_note && <p className="text-sm whitespace-pre-line break-words text-muted-foreground">{tr("Special requests", "طلبات خاصة")}: {item.custom_note}</p>}
                </div>
                <span className="font-medium">{money(item.line_total, lang)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-5 ms-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Subtotal", "المجموع الفرعي")}</dt><dd>{money(order.subtotal, lang)}</dd></div>
            {order.discount_amount > 0 && <div className="flex justify-between text-forest"><dt>{tr("Discount", "الخصم")}</dt><dd>−{money(order.discount_amount, lang)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted-foreground">{tr("Delivery fee", "رسوم التوصيل")}</dt><dd>{order.delivery_fee > 0 ? money(order.delivery_fee, lang) : tr("Free", "مجاني")}</dd></div>
            <div className="flex justify-between border-t border-border pt-3 text-lg font-medium text-primary"><dt>{tr("Total", "الإجمالي")}</dt><dd>{money(order.total, lang)}</dd></div>
          </dl>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <InvoiceActions order={order} settings={settings} />
            <Button asChild variant="ghost"><Link to="/shop">{tr("Continue shopping", "متابعة التسوق")}</Link></Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{tr("Keep this page's link to check your order later.", "احتفظ برابط هذه الصفحة لمتابعة طلبك لاحقًا.")}</p>
        </div>
      </section>
    </StoreLayout>
  );
}
