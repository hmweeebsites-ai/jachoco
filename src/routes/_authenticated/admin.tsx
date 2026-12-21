import { useEffect, useRef } from "react";
import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Boxes, ExternalLink, LayoutDashboard, LogOut, Paintbrush, Percent, ShoppingBag, Tags, Truck, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchOverview } from "@/lib/admin";
import { useLang } from "@/lib/i18n";
import { Logo } from "@/components/store/Logo";
import { LangSwitch } from "@/components/store/StoreLayout";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (data !== true) {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }
  },
  head: () => ({ meta: [{ title: "Dashboard — JA Chocolicious" }, { name: "robots", content: "noindex" }] }),
  component: AdminLayout,
});

function AdminLayout() {
  const { tr } = useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: fetchOverview, refetchInterval: 30_000 });
  const lastNew = useRef<number | null>(null);

  // Order notification: tell the admin when a new order arrives while the dashboard is open.
  useEffect(() => {
    const n = overview.data?.new_orders;
    if (n === undefined) return;
    if (lastNew.current !== null && n > lastNew.current) {
      toast.info(tr("A new order has arrived", "وصل طلب جديد"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
    }
    lastNew.current = n;
  }, [overview.data?.new_orders, tr, queryClient]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/login", replace: true });
  }

  const items = [
    { to: "/admin", label: tr("Overview", "نظرة عامة"), icon: LayoutDashboard, exact: true, badge: 0 },
    { to: "/admin/orders", label: tr("Orders", "الطلبات"), icon: ShoppingBag, badge: overview.data?.new_orders ?? 0 },
    { to: "/admin/products", label: tr("Products", "المنتجات"), icon: Boxes, badge: overview.data?.low_stock ?? 0 },
    { to: "/admin/categories", label: tr("Categories", "الفئات"), icon: Tags, badge: 0 },
    { to: "/admin/customers", label: tr("Customers", "العملاء"), icon: Users, badge: 0 },
    { to: "/admin/delivery", label: tr("Delivery", "التوصيل"), icon: Truck, badge: 0 },
    { to: "/admin/discounts", label: tr("Discounts", "الخصومات"), icon: Percent, badge: 0 },
    { to: "/admin/content", label: tr("Website & settings", "الموقع والإعدادات"), icon: Paintbrush, badge: 0 },
    { to: "/admin/reports", label: tr("Reports", "التقارير"), icon: BarChart3, badge: 0 },
  ] as const;

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:px-5 md:py-6">
          <Logo className="h-12 text-cream md:mx-auto md:h-24" />
          <div className="flex items-center gap-2 md:mt-5 md:justify-center">
            <LangSwitch className="text-cream" />
            <button type="button" onClick={() => void signOut()} className="rounded-full p-2 hover:bg-sidebar-accent md:hidden" aria-label={tr("Sign out", "تسجيل الخروج")}>
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-y-auto md:px-3">
          {items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              {...("exact" in item ? { activeOptions: { exact: true } } : {})}
              className="flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm text-sidebar-foreground/85 hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}
            >
              <item.icon className="size-4 shrink-0" />
              <span className="whitespace-nowrap">{item.label}</span>
              {item.badge > 0 && <span className="ms-auto rounded-full bg-gold px-1.5 text-xs font-medium text-burgundy-deep">{item.badge}</span>}
            </Link>
          ))}
        </nav>
        <div className="hidden space-y-1 border-t border-sidebar-border p-3 text-sm md:block">
          <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-md px-3 py-2 hover:bg-sidebar-accent">
            <ExternalLink className="size-4" /> {tr("View the store", "عرض المتجر")}
          </a>
          <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 hover:bg-sidebar-accent">
            <LogOut className="size-4" /> {tr("Sign out", "تسجيل الخروج")}
          </button>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
