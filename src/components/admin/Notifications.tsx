import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, CreditCard, PackageMinus, PackageX, ShoppingBag, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchNotificationSettings, fetchNotifications, fetchUnreadCount, markRead, type AdminNotification } from "@/lib/admin-notifications";
import { adminText, type NotificationData } from "@/lib/notify";
import { playChime } from "@/lib/sound";
import { useLang } from "@/lib/i18n";
import { dateTime } from "@/lib/format";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusBadge } from "@/components/admin/ui";

const ICON: Record<string, typeof Bell> = { new_order: ShoppingBag, paid: CreditCard, status_change: BellRing, cancelled: XCircle, low_stock: PackageMinus, out_of_stock: PackageX };

/** Live data when the order or product still exists, otherwise what was recorded when the event happened. */
function liveData(n: AdminNotification): NotificationData {
  return {
    ...n.data,
    ...(n.orders ? { order_number: n.orders.order_number, customer_name: n.orders.customer_name, total: n.orders.total } : {}),
    ...(n.products ? { name_en: n.products.name_en, name_ar: n.products.name_ar } : {}),
  };
}

export function NotificationRow({ n, onOpen, compact }: { n: AdminNotification; onOpen: () => void; compact?: boolean }) {
  const { lang } = useLang();
  const text = adminText(n.kind, liveData(n), lang);
  const Icon = ICON[n.kind] ?? Bell;
  const body = (
    <span className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 text-start">
      <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${n.read_at ? "bg-muted text-muted-foreground" : "bg-gold/30 text-burgundy-deep"}`}><Icon className="size-4" /></span>
      <span className="min-w-0">
        <span className={`block truncate text-sm ${n.read_at ? "" : "font-medium"}`}>{text.title}</span>
        {text.body && <span className="block truncate text-sm text-muted-foreground">{text.body}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {n.orders && <StatusBadge kind="order" value={n.orders.status} />}
          <span>{dateTime(n.created_at, lang)}</span>
        </span>
      </span>
    </span>
  );
  const cls = `block w-full rounded-md ${compact ? "px-2 py-2" : "px-3 py-3"} hover:bg-accent`;
  if (n.order_id) return <Link to="/admin/orders/$id" params={{ id: n.order_id }} className={cls} onClick={onOpen}>{body}</Link>;
  if (n.product_id) return <Link to="/admin/products" className={cls} onClick={onOpen}>{body}</Link>;
  return <button type="button" className={cls} onClick={onOpen}>{body}</button>;
}

/** Listens for new alerts while the dashboard is open: refreshes the lists, shows a message and plays the sound. */
export function useLiveNotifications() {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const settings = useQuery({ queryKey: ["admin", "notification-settings"], queryFn: fetchNotificationSettings, staleTime: 60_000 });
  const latest = useRef({ lang, tr, sound: settings.data?.sound });
  latest.current = { lang, tr, sound: settings.data?.sound };
  const seen = useRef(new Set<string>());

  useEffect(() => {
    let joined = false;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] });
    const channel = supabase
      .channel(`admin-notifications-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const row = payload.new as { id: string; kind: string; data: NotificationData; order_id: string | null };
        // The same alert is never announced twice in one tab.
        if (seen.current.has(row.id)) return;
        seen.current.add(row.id);
        refresh();
        void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
        if (row.order_id) void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
        const now = latest.current;
        const text = adminText(row.kind, row.data, now.lang);
        const orderId = row.order_id;
        toast(text.title, {
          ...(text.body ? { description: text.body } : {}),
          ...(orderId ? { action: { label: now.tr("Open", "فتح"), onClick: () => void navigate({ to: "/admin/orders/$id", params: { id: orderId } }) } } : {}),
        });
        if (now.sound?.enabled ?? true) playChime(now.sound?.volume ?? 0.7);
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // After a reconnect, alerts that arrived meanwhile are not replayed: read them again.
        if (joined) refresh();
        joined = true;
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, navigate]);
}

export function useUnreadCount() {
  return useQuery({ queryKey: ["admin", "notifications", "unread"], queryFn: fetchUnreadCount, refetchInterval: 60_000 });
}

/** The bell: unread count and the latest alerts. */
export function NotificationBell() {
  const { tr } = useLang();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const recent = useQuery({ queryKey: ["admin", "notifications", "recent"], queryFn: () => fetchNotifications(8, false), enabled: open });
  const count = unread.data ?? 0;

  async function openOne(n: AdminNotification) {
    setOpen(false);
    if (n.read_at) return;
    await markRead(n.id).catch(() => undefined);
    await queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="relative rounded-full p-2 hover:bg-sidebar-accent" aria-label={count > 0 ? tr(`Notifications, ${count} unread`, `الإشعارات، ${count} غير مقروءة`) : tr("Notifications", "الإشعارات")}>
          <Bell className="size-4" />
          {count > 0 && <span className="absolute -end-0.5 -top-0.5 min-w-4 rounded-full bg-gold px-1 text-center text-[0.65rem] leading-4 font-medium text-burgundy-deep">{count > 99 ? "99+" : count}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-2">
        <p className="px-2 pt-1 pb-2 text-sm font-medium text-primary">{tr("Notifications", "الإشعارات")}</p>
        {recent.isPending ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>
        ) : recent.isError ? (
          <p className="px-2 py-6 text-center text-sm text-destructive">{tr("This could not be loaded. Check your internet connection and try again.", "تعذر التحميل. تحقق من اتصال الإنترنت وحاول مرة أخرى.")}</p>
        ) : recent.data.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{tr("No notifications yet.", "لا توجد إشعارات بعد.")}</p>
        ) : (
          <ul className="max-h-[60vh] space-y-0.5 overflow-y-auto">
            {recent.data.map((n) => <li key={n.id}><NotificationRow n={n} compact onOpen={() => void openOne(n)} /></li>)}
          </ul>
        )}
        <Link to="/admin/notifications" onClick={() => setOpen(false)} className="mt-2 block rounded-md border-t border-border px-2 pt-3 pb-1 text-center text-sm text-primary underline-offset-4 hover:underline">
          {tr("All notifications and settings", "كل الإشعارات والإعدادات")}
        </Link>
      </PopoverContent>
    </Popover>
  );
}
