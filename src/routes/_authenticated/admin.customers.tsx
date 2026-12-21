import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/i18n";
import { downloadCsv } from "@/lib/csv";
import { dateOnly, dateTime, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading, LoadError, PageHeader } from "@/components/admin/ui";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  validateSearch: z.object({ q: z.string().optional() }),
  component: Customers,
});

function Customers() {
  const { tr, lang } = useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const list = useQuery({
    queryKey: ["admin", "customers"],
    queryFn: async () => {
      const all: { customer_phone: string; customer_name: string; customer_email: string; orders_count: number; total_spent: number; last_order_at: string }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.rpc("admin_customers").range(from, from + 999);
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) break;
      }
      return all;
    },
  });
  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError retry={() => void list.refetch()} />;
  const q = (search.q ?? "").trim().toLowerCase();
  const rows = list.data.filter((c) => !q || c.customer_name.toLowerCase().includes(q) || c.customer_phone.includes(q) || (c.customer_email ?? "").toLowerCase().includes(q));

  return (
    <>
      <PageHeader
        title={tr("Customers", "العملاء")}
        hint={tr("Everyone who has ordered, grouped by phone number, with how many times they ordered and how much they spent.", "كل من طلب من المتجر، مجمّعين حسب رقم الهاتف، مع عدد طلباتهم وإجمالي ما أنفقوه.")}
        actions={
          <Button variant="outline" onClick={() => downloadCsv("customers.csv", ["Name", "Phone", "Email", "Orders", "Total spent", "Last order"], rows.map((c) => [c.customer_name, c.customer_phone, c.customer_email, c.orders_count, c.total_spent, dateTime(c.last_order_at, "en")]))}>
            <Download /> {tr("Download as spreadsheet", "تنزيل كجدول بيانات")}
          </Button>
        }
      />
      <label className="relative block max-w-sm">
        <span className="sr-only">{tr("Search customers", "ابحث عن عميل")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="bg-card ps-9" placeholder={tr("Search by name, phone or email", "ابحث بالاسم أو الهاتف أو البريد")} value={search.q ?? ""} onChange={(e) => void navigate({ to: ".", replace: true, search: e.target.value ? { q: e.target.value } : {} })} />
      </label>
      <div className="mt-4">
        {rows.length === 0 ? (
          <p className="rounded-md border border-border bg-card p-10 text-center text-muted-foreground">{q ? tr("No customers match your search.", "لا يوجد عملاء يطابقون بحثك.") : tr("No customers yet. They appear here after their first order.", "لا يوجد عملاء بعد. يظهرون هنا بعد أول طلب.")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border bg-card">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="p-3 text-start font-medium">{tr("Customer", "العميل")}</th>
                  <th className="p-3 text-start font-medium">{tr("Phone", "الهاتف")}</th>
                  <th className="p-3 text-start font-medium">{tr("Orders", "الطلبات")}</th>
                  <th className="p-3 text-start font-medium">{tr("Total spent", "إجمالي الإنفاق")}</th>
                  <th className="p-3 text-start font-medium">{tr("Last order", "آخر طلب")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((c) => (
                  <tr key={c.customer_phone}>
                    <td className="p-3 font-medium">{c.customer_name}{c.customer_email && <span className="block text-xs font-normal text-muted-foreground">{c.customer_email}</span>}</td>
                    <td className="p-3" dir="ltr">{c.customer_phone}</td>
                    <td className="p-3"><Link to="/admin/orders" search={{ q: c.customer_phone, page: 1 }} className="text-primary underline-offset-4 hover:underline">{tr(`${c.orders_count} orders`, `${c.orders_count} طلب`)}</Link></td>
                    <td className="p-3 whitespace-nowrap">{money(Number(c.total_spent), lang)}</td>
                    <td className="p-3 whitespace-nowrap">{dateOnly(c.last_order_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
