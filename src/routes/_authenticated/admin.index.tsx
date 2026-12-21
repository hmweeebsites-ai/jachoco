import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchOverview } from "@/lib/admin";
import { useLang } from "@/lib/i18n";
import { dateTime, dubaiDay, money } from "@/lib/format";
import { Loading, LoadError, PageHeader, Panel, StatusBadge } from "@/components/admin/ui";
import { BarChart } from "@/components/admin/BarChart";

export const Route = createFileRoute("/_authenticated/admin/")({ component: Overview });

function Overview() {
  const { tr, lang, pick } = useLang();
  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: fetchOverview, refetchInterval: 30_000 });
  const to = dubaiDay(new Date());
  const from = dubaiDay(new Date(Date.now() - 13 * 86_400_000));
  const sales = useQuery({
    queryKey: ["admin", "sales", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_sales_by_day", { _from: from, _to: to });
      if (error) throw error;
      return data;
    },
  });
  const recent = useQuery({
    queryKey: ["admin", "orders", "recent"],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("id, order_number, customer_name, total, status, payment_status, created_at").order("created_at", { ascending: false }).limit(6);
      if (error) throw error;
      return data;
    },
  });
  const lowStock = useQuery({
    queryKey: ["admin", "products", "low"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name_en, name_ar, stock, low_stock_threshold").order("stock").limit(50);
      if (error) throw error;
      return data.filter((p) => p.stock <= p.low_stock_threshold).slice(0, 8);
    },
  });

  if (overview.isPending) return <Loading />;
  if (overview.isError) return <LoadError retry={() => void overview.refetch()} />;
  const o = overview.data;
  const cards = [
    { label: tr("Orders today", "طلبات اليوم"), value: String(o.orders_today) },
    { label: tr("Sales today", "مبيعات اليوم"), value: money(o.revenue_today, lang) },
    { label: tr("Sales this month", "مبيعات هذا الشهر"), value: money(o.revenue_month, lang) },
    { label: tr("New orders to review", "طلبات جديدة للمراجعة"), value: String(o.new_orders) },
    { label: tr("Unpaid orders", "طلبات غير مدفوعة"), value: `${o.unpaid_orders} · ${money(o.unpaid_amount, lang)}` },
    { label: tr("Customers", "العملاء"), value: String(o.customers) },
  ];

  return (
    <>
      <PageHeader title={tr("Overview", "نظرة عامة")} hint={tr("A quick look at how the store is doing today. It refreshes by itself every 30 seconds.", "نظرة سريعة على أداء المتجر اليوم. تُحدَّث تلقائيًا كل 30 ثانية.")} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-md border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">{c.label}</p>
            <p className="mt-2 text-2xl font-medium text-primary">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title={tr("Sales in the last 14 days", "المبيعات في آخر 14 يومًا")} hint={tr("Cancelled orders are not counted.", "لا تُحتسب الطلبات الملغاة.")}>
          {sales.data ? <BarChart points={sales.data.map((d) => ({ label: d.day.slice(5), value: Number(d.revenue), note: `${d.orders}` }))} /> : <Loading />}
        </Panel>
        <Panel title={tr("Stock alerts", "تنبيهات المخزون")} hint={tr("Products at or below their low-stock level.", "منتجات وصلت إلى حد المخزون المنخفض أو أقل.")}>
          {lowStock.data?.length === 0 && <p className="text-sm text-muted-foreground">{tr("All products are well stocked.", "جميع المنتجات متوفرة بكميات جيدة.")}</p>}
          <ul className="divide-y divide-border">
            {lowStock.data?.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate">{pick(p, "name")}</span>
                <span className={`shrink-0 font-medium ${p.stock === 0 ? "text-destructive" : "text-chocolate"}`}>
                  {p.stock === 0 ? tr("Sold out", "نفدت الكمية") : tr(`${p.stock} left`, `بقي ${p.stock}`)}
                </span>
              </li>
            ))}
          </ul>
          <Link to="/admin/products" className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline">{tr("Manage products", "إدارة المنتجات")}</Link>
        </Panel>
      </div>

      <Panel className="mt-6" title={tr("Latest orders", "أحدث الطلبات")}>
        {recent.data?.length === 0 && <p className="text-sm text-muted-foreground">{tr("No orders yet. New orders will appear here.", "لا توجد طلبات بعد. ستظهر الطلبات الجديدة هنا.")}</p>}
        <ul className="divide-y divide-border">
          {recent.data?.map((r) => (
            <li key={r.id}>
              <Link to="/admin/orders/$id" params={{ id: r.id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm hover:text-primary">
                <span className="min-w-0">
                  <span className="font-medium" dir="ltr">{r.order_number}</span> · <span>{r.customer_name}</span>
                  <span className="block text-xs text-muted-foreground">{dateTime(r.created_at, lang)}</span>
                </span>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  <StatusBadge kind="order" value={r.status} />
                  <StatusBadge kind="payment" value={r.payment_status} />
                  <span className="font-medium">{money(r.total, lang)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/admin/orders" className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline">{tr("See all orders", "عرض كل الطلبات")}</Link>
      </Panel>
    </>
  );
}
