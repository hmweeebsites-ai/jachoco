import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { downloadCsv } from "@/lib/csv";
import { dubaiDay, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Loading, LoadError, PageHeader, Panel } from "@/components/admin/ui";
import { BarChart } from "@/components/admin/BarChart";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  validateSearch: z.object({ from: z.string().optional(), to: z.string().optional() }),
  component: Reports,
});

const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

function Reports() {
  const { tr, lang, pick } = useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const to = isDay(search.to) ? search.to : dubaiDay(new Date());
  let from = isDay(search.from) ? search.from : dubaiDay(new Date(Date.now() - 29 * 86_400_000));
  if (from > to) from = to;
  // At most one year per report, so the chart stays readable.
  const earliest = dubaiDay(new Date(new Date(`${to}T12:00:00Z`).getTime() - 365 * 86_400_000));
  if (from < earliest) from = earliest;

  const sales = useQuery({
    queryKey: ["admin", "sales", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_sales_by_day", { _from: from, _to: to });
      if (error) throw error;
      return data;
    },
  });
  const top = useQuery({
    queryKey: ["admin", "top", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_top_products", { _from: from, _to: to });
      if (error) throw error;
      return data;
    },
  });
  const setRange = (patch: { from?: string; to?: string }) => void navigate({ to: ".", replace: true, search: { from, to, ...patch } });

  const days = sales.data ?? [];
  const revenue = days.reduce((s, d) => s + Number(d.revenue), 0);
  const orders = days.reduce((s, d) => s + Number(d.orders), 0);

  return (
    <>
      <PageHeader
        title={tr("Reports", "التقارير")}
        hint={tr("Sales and best-selling products for any period. Cancelled orders are not counted.", "المبيعات والمنتجات الأكثر مبيعًا لأي فترة. لا تُحتسب الطلبات الملغاة.")}
        actions={
          <>
            <Button variant="outline" disabled={!sales.data} onClick={() => downloadCsv(`sales-${from}-to-${to}.csv`, ["Day", "Orders", "Sales (AED)"], days.map((d) => [d.day, d.orders, d.revenue]))}><Download /> {tr("Export sales CSV", "تصدير المبيعات CSV")}</Button>
            <Button variant="outline" disabled={!top.data} onClick={() => downloadCsv(`products-${from}-to-${to}.csv`, ["Product", "Product (AR)", "Quantity", "Sales (AED)"], (top.data ?? []).map((p) => [p.name_en, p.name_ar, p.quantity, p.revenue]))}><Download /> {tr("Export products CSV", "تصدير المنتجات CSV")}</Button>
          </>
        }
      />
      <div className="grid max-w-md grid-cols-2 gap-3">
        <Field label={tr("From", "من")} type="date" dir="ltr" value={from} onChange={(v) => setRange({ from: v })} />
        <Field label={tr("To", "إلى")} type="date" dir="ltr" value={to} onChange={(v) => setRange({ to: v })} />
      </div>
      {sales.isPending || top.isPending ? <Loading /> : sales.isError || top.isError ? <div className="mt-6"><LoadError retry={() => { void sales.refetch(); void top.refetch(); }} /></div> : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
            {[
              { label: tr("Sales", "المبيعات"), value: money(revenue, lang) },
              { label: tr("Orders", "الطلبات"), value: String(orders) },
              { label: tr("Average order", "متوسط الطلب"), value: money(orders > 0 ? Math.round((revenue / orders) * 100) / 100 : 0, lang) },
            ].map((c) => (
              <div key={c.label} className="rounded-md border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">{c.label}</p>
                <p className="mt-2 text-2xl font-medium text-primary">{c.value}</p>
              </div>
            ))}
          </div>
          <Panel className="mt-6" title={tr("Sales by day", "المبيعات حسب اليوم")}>
            <BarChart points={days.map((d) => ({ label: d.day.slice(5), value: Number(d.revenue), note: String(d.orders) }))} />
          </Panel>
          <Panel className="mt-6" title={tr("Best-selling products", "المنتجات الأكثر مبيعًا")}>
            {top.data.length === 0 ? <p className="text-sm text-muted-foreground">{tr("No products sold in this period.", "لم تُبع منتجات في هذه الفترة.")}</p> : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th className="py-2 text-start font-medium">{tr("Product", "المنتج")}</th>
                    <th className="py-2 text-start font-medium">{tr("Quantity sold", "الكمية المباعة")}</th>
                    <th className="py-2 text-end font-medium">{tr("Sales", "المبيعات")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {top.data.map((p) => (
                    <tr key={p.name_en}><td className="py-2.5">{pick(p, "name")}</td><td className="py-2.5">{p.quantity}</td><td className="py-2.5 text-end">{money(Number(p.revenue), lang)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
