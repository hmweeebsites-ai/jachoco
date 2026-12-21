import type { Ref } from "react";
import type { OrderView } from "@/lib/catalog";
import type { SiteSettings } from "@/lib/settings";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, bi } from "@/lib/labels";
import { DEFAULT_LOGO_URL } from "@/components/store/Logo";

const num = (n: number) => new Intl.NumberFormat("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }).format(new Date(iso));

function Both({ en, ar, className }: { en: string; ar: string; className?: string }) {
  return (
    <span className={className}>
      {en} / <span dir="rtl" lang="ar">{ar}</span>
    </span>
  );
}

/**
 * The printable order invoice. Always A4 width and always shows Arabic and English together,
 * so the same sheet works for the admin and the customer in either language.
 */
export function InvoiceSheet({ order, settings, ref }: { order: OrderView; settings: SiteSettings; ref?: Ref<HTMLDivElement> }) {
  const method = bi(PAYMENT_METHOD_LABEL, order.payment_method);
  const status = bi(PAYMENT_STATUS_LABEL, order.payment_status);
  const paid = order.payment_status === "paid";
  const contact = [settings.contact.phone, settings.contact.email].filter(Boolean).join("  ·  ");

  return (
    <div ref={ref} dir="ltr" className="w-[794px] bg-white p-12 font-sans text-[13px] leading-relaxed text-foreground">
      <div className="flex items-start justify-between border-b-2 border-burgundy pb-6">
        <img src={settings.logo_url ?? DEFAULT_LOGO_URL} alt="JA Chocolicious" className="h-28 w-auto object-contain" />
        <div className="text-end">
          <h1 className="text-3xl text-burgundy">
            <Both en="Invoice" ar="فاتورة" />
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            <Both en="Order invoice / receipt" ar="فاتورة طلب / إيصال" />
          </p>
          <table className="ms-auto mt-4 text-[13px]">
            <tbody>
              <tr>
                <td className="pe-4 text-muted-foreground"><Both en="Invoice no." ar="رقم الفاتورة" /></td>
                <td className="font-medium">{order.invoice_number}</td>
              </tr>
              <tr>
                <td className="pe-4 text-muted-foreground"><Both en="Order no." ar="رقم الطلب" /></td>
                <td className="font-medium">{order.order_number}</td>
              </tr>
              <tr>
                <td className="pe-4 text-muted-foreground"><Both en="Date" ar="التاريخ" /></td>
                <td className="font-medium">{day(order.created_at)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-8">
        <div>
          <h2 className="text-base text-burgundy"><Both en="Customer" ar="العميل" /></h2>
          <p className="mt-2 font-medium" dir="auto">{order.customer_name}</p>
          <p dir="ltr">{order.customer_phone}</p>
          {order.customer_email && <p>{order.customer_email}</p>}
        </div>
        <div>
          <h2 className="text-base text-burgundy"><Both en="Delivery address" ar="عنوان التوصيل" /></h2>
          {(order.zone_name_en || order.zone_name_ar) && (
            <p className="mt-2 font-medium"><Both en={order.zone_name_en} ar={order.zone_name_ar} /></p>
          )}
          {order.area && <p><Both en="Area" ar="المنطقة" />: <span dir="auto">{order.area}</span></p>}
          {order.villa_number && <p><Both en="Villa no." ar="رقم الفيلا" />: <span dir="auto">{order.villa_number}</span></p>}
          {order.address && <p className="whitespace-pre-line" dir="auto">{order.address}</p>}
          {order.location_url && <p className="text-xs break-all text-muted-foreground" dir="ltr">{order.location_url}</p>}
        </div>
      </div>

      <table className="mt-8 w-full border-collapse">
        <thead>
          <tr className="bg-burgundy text-cream">
            <th className="px-3 py-2.5 text-start font-medium"><Both en="Product" ar="المنتج" /></th>
            <th className="px-3 py-2.5 text-center font-medium"><Both en="Qty" ar="الكمية" /></th>
            <th className="px-3 py-2.5 text-end font-medium"><Both en="Price" ar="السعر" /></th>
            <th className="px-3 py-2.5 text-end font-medium"><Both en="Total" ar="الإجمالي" /></th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, i) => (
            <tr key={i} className="border-b border-border">
              <td className="px-3 py-3">
                <span className="font-medium">{item.name_en}</span> / <span dir="rtl" lang="ar">{item.name_ar}</span>
                {item.options_en && <span className="block text-xs text-muted-foreground">{item.options_en}</span>}
                {item.logo_path && <span className="block text-xs text-muted-foreground"><Both en="Custom Tray — customer logo attached" ar="صينية مخصصة — شعار العميل مرفق" /></span>}
                {item.custom_note && <span className="block text-xs whitespace-pre-line text-muted-foreground" dir="auto">{item.custom_note}</span>}
              </td>
              <td className="px-3 py-3 text-center">{item.quantity}</td>
              <td className="px-3 py-3 text-end">{num(item.unit_price)}</td>
              <td className="px-3 py-3 text-end">{num(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 flex justify-between gap-8">
        <div className="max-w-[330px] rounded-md border border-border p-4">
          <p className="text-muted-foreground"><Both en="Payment method" ar="طريقة الدفع" /></p>
          <p className="font-medium"><Both en={method.en} ar={method.ar} /></p>
          <p className="mt-3 text-muted-foreground"><Both en="Payment status" ar="حالة الدفع" /></p>
          <p className={`inline-block rounded-sm px-2.5 py-1 font-medium ${paid ? "bg-forest text-cream" : "bg-gold/30 text-burgundy-deep"}`}>
            <Both en={status.en} ar={status.ar} />
          </p>
        </div>
        <table className="w-[300px] self-start">
          <tbody>
            <tr>
              <td className="py-1.5 text-muted-foreground"><Both en="Subtotal" ar="المجموع الفرعي" /></td>
              <td className="py-1.5 text-end">{num(order.subtotal)}</td>
            </tr>
            {order.discount_amount > 0 && (
              <tr>
                <td className="py-1.5 text-muted-foreground">
                  <Both en="Discount" ar="الخصم" /> {order.discount_code ? `(${order.discount_code})` : ""}
                </td>
                <td className="py-1.5 text-end">−{num(order.discount_amount)}</td>
              </tr>
            )}
            <tr>
              <td className="py-1.5 text-muted-foreground"><Both en="Delivery fee" ar="رسوم التوصيل" /></td>
              <td className="py-1.5 text-end">{num(order.delivery_fee)}</td>
            </tr>
            <tr className="border-t-2 border-burgundy text-base">
              <td className="py-2.5 font-medium text-burgundy"><Both en="Total (AED)" ar="الإجمالي (درهم)" /></td>
              <td className="py-2.5 text-end font-semibold text-burgundy">{num(order.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {order.notes && (
        <p className="mt-6 text-muted-foreground">
          <Both en="Order notes" ar="ملاحظات الطلب" />: <span className="text-foreground" dir="auto">{order.notes}</span>
        </p>
      )}

      <div className="mt-10 border-t border-border pt-5 text-center">
        <p>{settings.invoice.note_en}</p>
        <p dir="rtl" lang="ar">{settings.invoice.note_ar}</p>
        {contact && <p className="mt-2 text-xs text-muted-foreground" dir="ltr">{contact}</p>}
        <p className="mt-3 text-[11px] text-muted-foreground">
          This is an order invoice/receipt, not a tax invoice. <span dir="rtl" lang="ar">هذه فاتورة طلب / إيصال وليست فاتورة ضريبية.</span>
        </p>
      </div>
    </div>
  );
}
