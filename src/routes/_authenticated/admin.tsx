import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, Bell, Boxes, ExternalLink, LayoutDashboard, LogOut, Menu, Paintbrush, Percent, ShoppingBag, Tags, Truck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchOverview } from "@/lib/admin";
import { ADMIN_APP_HEAD } from "@/lib/admin-app";
import { forgetAdminDevice, useAdminPush } from "@/lib/admin-push";
import { unregisterDevice } from "@/lib/notify.functions";
import { useLang } from "@/lib/i18n";
import { Logo } from "@/components/store/Logo";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { LangSwitch } from "@/components/store/StoreLayout";
import { NotificationBell, useLiveNotifications, useUnreadCount } from "@/components/admin/Notifications";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (data !== true) {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }
  },
  head: () => ({ links: ADMIN_APP_HEAD.links, meta: [{ title: "Dashboard — JA Chocolicious" }, { name: "robots", content: "noindex" }, ...ADMIN_APP_HEAD.meta] }),
  component: AdminLayout,
});

function AdminLayout() {
  const { tr } = useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: fetchOverview, refetchInterval: 30_000 });
  // New orders, status changes and stock alerts arrive live while the dashboard is open.
  useLiveNotifications();
  const unread = useUnreadCount();
  const unregister = useServerFn(unregisterDevice);
  // Keeps this device's registration current, whichever dashboard page is opened first.
  useAdminPush();
  const [menuOpen, setMenuOpen] = useState(false);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    // A signed-out device must not keep receiving order alerts.
    await forgetAdminDevice((endpoint) => unregister({ data: { endpoint } }));
    await supabase.auth.signOut();
    await navigate({ to: "/login", replace: true });
  }

  const nav = {
    overview: { to: "/admin", label: tr("Home", "الرئيسية"), icon: LayoutDashboard, exact: true, badge: 0 },
    orders: { to: "/admin/orders", label: tr("Orders", "الطلبات"), icon: ShoppingBag, exact: false, badge: overview.data?.new_orders ?? 0 },
    notifications: { to: "/admin/notifications", label: tr("Notifications", "الإشعارات"), icon: Bell, exact: false, badge: unread.data ?? 0 },
    products: { to: "/admin/products", label: tr("Products", "المنتجات"), icon: Boxes, exact: false, badge: overview.data?.low_stock ?? 0 },
    categories: { to: "/admin/categories", label: tr("Categories", "الفئات"), icon: Tags, exact: false, badge: 0 },
    discounts: { to: "/admin/discounts", label: tr("Discount codes", "رموز الخصم"), icon: Percent, exact: false, badge: 0 },
    delivery: { to: "/admin/delivery", label: tr("Delivery", "التوصيل"), icon: Truck, exact: false, badge: 0 },
    customers: { to: "/admin/customers", label: tr("Customers", "العملاء"), icon: Users, exact: false, badge: 0 },
    reports: { to: "/admin/reports", label: tr("Sales reports", "تقارير المبيعات"), icon: BarChart3, exact: false, badge: 0 },
    content: { to: "/admin/content", label: tr("Website & settings", "الموقع والإعدادات"), icon: Paintbrush, exact: false, badge: 0 },
  } as const;
  // Daily work first, then the shop's contents, then the things that are rarely changed.
  const groups = [
    { title: tr("Every day", "يوميًا"), items: [nav.overview, nav.orders, nav.notifications] },
    { title: tr("Your shop", "متجرك"), items: [nav.products, nav.categories, nav.discounts, nav.delivery] },
    { title: tr("More", "المزيد"), items: [nav.customers, nav.reports, nav.content] },
  ];
  const badge = (n: number) => n > 0 && <span className="ms-auto rounded-full bg-gold px-1.5 text-xs font-medium text-burgundy-deep">{n}</span>;

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:px-5 md:py-6">
          <Logo className="h-12 text-cream md:mx-auto md:h-24" />
          <div className="flex items-center gap-2 md:mt-5 md:justify-center">
            <NotificationBell />
            <LangSwitch className="text-cream" />
          </div>
        </div>
        <nav className="hidden px-3 md:block md:flex-1 md:overflow-y-auto" aria-label={tr("Dashboard menu", "قائمة لوحة التحكم")}>
          {groups.map((group) => (
            <div key={group.title} className="mb-4">
              <p className="px-3 pb-1 text-xs tracking-wide text-sidebar-foreground/60">{group.title}</p>
              {group.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: item.exact }}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-sidebar-foreground/85 hover:bg-sidebar-accent"
                  activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}
                >
                  <item.icon className="size-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {badge(item.badge)}
                </Link>
              ))}
            </div>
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
      <main className="min-w-0 px-4 pt-6 pb-28 sm:px-8 sm:pt-8 md:pb-8">
        <Outlet />
      </main>

      {/* Phones: the three most used screens are always one tap away; everything else is in the menu. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] text-sidebar-foreground md:hidden" aria-label={tr("Dashboard menu", "قائمة لوحة التحكم")}>
        {[nav.overview, nav.orders, nav.products].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: item.exact }}
            className="relative flex flex-col items-center gap-1 px-1 py-2.5 text-xs text-sidebar-foreground/80"
            activeProps={{ className: "text-sidebar-accent-foreground font-medium bg-sidebar-accent" }}
          >
            <item.icon className="size-5" />
            <span>{item.label}</span>
            {item.badge > 0 && <span className="absolute end-[22%] top-1.5 min-w-4 rounded-full bg-gold px-1 text-center text-[0.65rem] leading-4 font-medium text-burgundy-deep">{item.badge}</span>}
          </Link>
        ))}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <button type="button" className="flex flex-col items-center gap-1 px-1 py-2.5 text-xs text-sidebar-foreground/80">
              <Menu className="size-5" />
              <span>{tr("Menu", "القائمة")}</span>
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-xl">
            <SheetHeader>
              <SheetTitle className="text-start text-primary">{tr("Menu", "القائمة")}</SheetTitle>
              <SheetDescription className="sr-only">{tr("All dashboard sections", "كل أقسام لوحة التحكم")}</SheetDescription>
            </SheetHeader>
            {groups.map((group) => (
              <div key={group.title} className="mt-4">
                <p className="pb-1 text-xs text-muted-foreground">{group.title}</p>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      activeOptions={{ exact: item.exact }}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-md border border-border bg-card px-3 py-3 text-sm"
                      activeProps={{ className: "border-primary text-primary font-medium" }}
                    >
                      <item.icon className="size-4 shrink-0" />
                      <span className="min-w-0 truncate">{item.label}</span>
                      {badge(item.badge)}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-border pt-4 text-sm">
              <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-md px-3 py-3 hover:bg-accent"><ExternalLink className="size-4" /> {tr("View the store", "عرض المتجر")}</a>
              <button type="button" onClick={() => void signOut()} className="flex items-center gap-2.5 rounded-md px-3 py-3 hover:bg-accent"><LogOut className="size-4" /> {tr("Sign out", "تسجيل الخروج")}</button>
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
