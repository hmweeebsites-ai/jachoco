import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useFlushNotifications } from "@/lib/admin-notifications";
import { supabase } from "@/integrations/supabase/client";
import { cleanSearch } from "@/lib/admin";
import { useLang } from "@/lib/i18n";
import { downloadCsv } from "@/lib/csv";
import { dateTime, money } from "@/lib/format";
import { ORDER_STATUSES, PAYMENT_METHOD_LABEL, PAYMENT_STATUSES, PAYMENT_STATUS_LABEL, STATUS_LABEL, bi } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loading, LoadError, PageHeader, StatusBadge } from "@/components/admin/ui";

const PAGE_SIZE = 25;
type ListRow = { id: string; order_number: string; customer_name: string; customer_phone: string; total: number; status: string; payment_status: string; created_at: string };

export const Route = createFileRoute("/_authenticated/admin/orders/")({
  validateSearch: z.object({ q: z.string().optional(), status: z.string().optional(), pay: z.string().optional(), page: z.number().default(1).catch(1) }),
  component: Orders,
});

function Orders() {
  const { tr, lang } = useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const page = Math.max(1, search.page);
  const q = cleanSearch(search.q ?? "");
  const status = ORDER_STATUSES.find((s) => s === search.status);
  const pay = PAYMENT_STATUSES.find((s) => s === search.pay);

  function filtered(columns: string) {
    let query = supabase.from("orders").select(columns, { count: "exact" });
    if (status) query = query.eq("status", status);
    if (pay) query = query.eq("payment_status", pay);
    if (q) query = query.or(`order_number.ilike.%${q}%,customer_name.ilike.%${q}%,customer_phone.ilike.%${q}%`);
    return query.order("created_at", { ascending: false }).order("id");
  }

  const list = useQuery({
    queryKey: ["admin", "orders", "list", { q, status, pay, page }],
    queryFn: async () => {
      const { data, error, count } = await filtered("id, order_number, customer_name, customer_phone, total, status, payment_status, created_at").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data as unknown as ListRow[], count: count ?? 0 };
    },
  });

  const flush = useFlushNotifications();
  const bulk = useMutation({
    mutationFn: async (patch: { status?: string; payment_status?: string }) => {
      const { error } = await supabase.from("orders").update(patch).in("id", selected);
      if (error) throw error;
    },
    onSuccess: async (_result, patch) => {
      if (patch.status) flush();
      toast.success(tr("Orders updated", "تم تحديث الطلبات"));
      setSelected([]);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: () => toast.error(tr("The orders could not be updated.", "تعذر تحديث الطلبات.")),
  });

  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true);
    try {
      type Row = { order_number: string; invoice_number: string; created_at: string; customer_name: string; customer_phone: string; customer_email: string | null; zone_name_en: string; area: string; villa_number: string; location_url: string; address: string; status: string; payment_method: string; payment_status: string; subtotal: number; discount_code: string | null; discount_amount: number; delivery_fee: number; total: number };
      const all: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await filtered("order_number, invoice_number, created_at, customer_name, customer_phone, customer_email, zone_name_en, address, status, payment_method, payment_status, subtotal, discount_code, discount_amount, delivery_fee, total").range(from, from + 999);
        if (error) throw error;
        const rows = data as unknown as Row[];
        all.push(...rows);
        if (rows.length === 0 || rows.length < 1000) break;
      }
      downloadCsv(
        "orders.csv",
        ["Order", "Invoice", "Date", "Customer", "Phone", "Email", "City / emirate", "Area", "Villa number", "Location", "Address", "Status", "Payment method", "Payment status", "Subtotal", "Discount code", "Discount", "Delivery", "Total"],
        all.map((o) => [o.order_number, o.invoice_number, dateTime(o.created_at, "en"), o.customer_name, o.customer_phone, o.customer_email, o.zone_name_en, o.area, o.villa_number, o.location_url, o.address, bi(STATUS_LABEL, o.status).en, bi(PAYMENT_METHOD_LABEL, o.payment_method).en, bi(PAYMENT_STATUS_LABEL, o.payment_status).en, o.subtotal, o.discount_code, o.discount_amount, o.delivery_fee, o.total]),
      );
    } catch {
      toast.error(tr("The export failed. Please try again.", "فشل التصدير. حاول مرة أخرى."));
    } finally {
      setExporting(false);
    }
  }

  const rows = list.data?.rows ?? [];
  const pages = Math.max(1, Math.ceil((list.data?.count ?? 0) / PAGE_SIZE));
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const setFilter = (patch: { q?: string; status?: string; pay?: string }) =>
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => {
        const next = { ...prev, ...patch, page: 1 };
        return { page: 1, ...(next.q ? { q: next.q } : {}), ...(next.status && next.status !== "all" ? { status: next.status } : {}), ...(next.pay && next.pay !== "all" ? { pay: next.pay } : {}) };
      },
    });

  return (
    <>
      <PageHeader
        title={tr("Orders", "الطلبات")}
        hint={tr("Tap an order to confirm it, mark it paid or get its invoice.", "اضغط على الطلب لتأكيده أو تسجيل الدفع أو الحصول على فاتورته.")}
        actions={<Button variant="outline" disabled={exporting} onClick={() => void exportCsv()}><Download /> {tr("Download as spreadsheet", "تنزيل كجدول بيانات")}</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
        <label className="relative block">
          <span className="sr-only">{tr("Search orders", "ابحث في الطلبات")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" className="bg-card ps-9" placeholder={tr("Search by order number, name or phone", "ابحث برقم الطلب أو الاسم أو الهاتف")} value={search.q ?? ""} onChange={(e) => setFilter({ q: e.target.value })} />
        </label>
        <Select value={status ?? "all"} onValueChange={(v) => setFilter({ status: v })}>
          <SelectTrigger className="bg-card" aria-label={tr("Order status", "حالة الطلب")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("All statuses", "كل الحالات")}</SelectItem>
            {ORDER_STATUSES.map((s) => <SelectItem key={s} value={s}>{tr(bi(STATUS_LABEL, s).en, bi(STATUS_LABEL, s).ar)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={pay ?? "all"} onValueChange={(v) => setFilter({ pay: v })}>
          <SelectTrigger className="bg-card" aria-label={tr("Payment status", "حالة الدفع")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("All payments", "كل حالات الدفع")}</SelectItem>
            {PAYMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{tr(bi(PAYMENT_STATUS_LABEL, s).en, bi(PAYMENT_STATUS_LABEL, s).ar)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {selected.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md bg-accent p-3 text-sm">
          <span className="font-medium">{tr(`${selected.length} selected`, `${selected.length} محدد`)}</span>
          <Select onValueChange={(v) => bulk.mutate({ status: v })}>
            <SelectTrigger className="h-8 w-44 bg-card"><SelectValue placeholder={tr("Change status to…", "تغيير الحالة إلى…")} /></SelectTrigger>
            <SelectContent>{ORDER_STATUSES.map((s) => <SelectItem key={s} value={s}>{tr(bi(STATUS_LABEL, s).en, bi(STATUS_LABEL, s).ar)}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ payment_status: "paid" })}>{tr("Mark as paid", "تحديد كمدفوع")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>{tr("Clear", "إلغاء التحديد")}</Button>
        </div>
      )}

      <div className="mt-4">
        {list.isPending ? <Loading /> : list.isError ? <LoadError retry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">
            {q || status || pay ? tr("No orders match these filters.", "لا توجد طلبات تطابق هذه الفلاتر.") : tr("No orders yet. They will appear here as soon as customers order.", "لا توجد طلبات بعد. ستظهر هنا فور طلب العملاء.")}
          </p>
        ) : (
          <>
          <ul className="space-y-3 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-md border border-border bg-card p-4">
                <Checkbox className="mt-1" checked={selected.includes(r.id)} onCheckedChange={(v) => setSelected((s) => (v === true ? [...s, r.id] : s.filter((id) => id !== r.id)))} aria-label={tr(`Select ${r.order_number}`, `تحديد ${r.order_number}`)} />
                <Link to="/admin/orders/$id" params={{ id: r.id }} className="min-w-0">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium text-primary" dir="ltr">{r.order_number}</span>
                    <span className="font-medium whitespace-nowrap">{money(r.total, lang)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm">{r.customer_name}</span>
                  <span className="block text-xs text-muted-foreground">{dateTime(r.created_at, lang)}</span>
                  <span className="mt-2 flex flex-wrap gap-2"><StatusBadge kind="order" value={r.status} /><StatusBadge kind="payment" value={r.payment_status} /></span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-md border border-border bg-card md:block">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="border-b border-border text-start text-muted-foreground">
                <tr>
                  <th className="w-10 p-3"><Checkbox checked={allSelected} onCheckedChange={(v) => setSelected(v === true ? rows.map((r) => r.id) : [])} aria-label={tr("Select all", "تحديد الكل")} /></th>
                  <th className="p-3 text-start font-medium">{tr("Order", "الطلب")}</th>
                  <th className="p-3 text-start font-medium">{tr("Customer", "العميل")}</th>
                  <th className="p-3 text-start font-medium">{tr("Date", "التاريخ")}</th>
                  <th className="p-3 text-start font-medium">{tr("Status", "الحالة")}</th>
                  <th className="p-3 text-start font-medium">{tr("Payment", "الدفع")}</th>
                  <th className="p-3 text-end font-medium">{tr("Total", "الإجمالي")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-accent/40">
                    <td className="p-3"><Checkbox checked={selected.includes(r.id)} onCheckedChange={(v) => setSelected((s) => (v === true ? [...s, r.id] : s.filter((id) => id !== r.id)))} aria-label={r.order_number} /></td>
                    <td className="p-3"><Link to="/admin/orders/$id" params={{ id: r.id }} className="font-medium text-primary underline-offset-4 hover:underline" dir="ltr">{r.order_number}</Link></td>
                    <td className="p-3">{r.customer_name}<span className="block text-xs text-muted-foreground" dir="ltr">{r.customer_phone}</span></td>
                    <td className="p-3 whitespace-nowrap">{dateTime(r.created_at, lang)}</td>
                    <td className="p-3"><StatusBadge kind="order" value={r.status} /></td>
                    <td className="p-3"><StatusBadge kind="payment" value={r.payment_status} /></td>
                    <td className="p-3 text-end font-medium whitespace-nowrap">{money(r.total, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page - 1 }) })}>{tr("Previous", "السابق")}</Button>
          <span>{tr(`Page ${page} of ${pages}`, `صفحة ${page} من ${pages}`)}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, page: page + 1 }) })}>{tr("Next", "التالي")}</Button>
        </div>
      )}
    </>
  );
}
