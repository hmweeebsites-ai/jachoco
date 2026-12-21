import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCheck, ChevronDown, Loader2, Play, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  clearNotifications, deleteNotification, fetchDeliveries, fetchNotificationSettings, fetchNotifications, markAllRead, markRead, saveNotificationSettings,
  type AdminNotification,
} from "@/lib/admin-notifications";
import { flushNotifications, getPushKey, registerAdminDevice, testNotification, unregisterDevice } from "@/lib/notify.functions";
import {
  ADMIN_CHANNELS, ADMIN_EVENTS, CUSTOMER_EMAIL_READY, CUSTOMER_EVENTS, WHATSAPP_READY, adminText, customerText,
  type AdminChannel, type AdminEvent, type CustomerEvent, type NotificationSettings,
} from "@/lib/notify";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { playChime } from "@/lib/sound";
import { useLang } from "@/lib/i18n";
import { dateTime } from "@/lib/format";
import { STATUS_LABEL, bi, type Bi } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Confirm, Loading, LoadError, PageHeader, Panel } from "@/components/admin/ui";
import { NotificationRow } from "@/components/admin/Notifications";

export const Route = createFileRoute("/_authenticated/admin/notifications")({
  validateSearch: (search): { tab?: "settings" } => (search["tab"] === "settings" ? { tab: "settings" } : {}),
  component: NotificationsPage,
});

const EVENT_LABEL: Record<AdminEvent, Bi> = {
  new_order: { en: "New order", ar: "طلب جديد" },
  paid: { en: "Payment received", ar: "استلام دفعة" },
  status_change: { en: "Order status changed", ar: "تغيّرت حالة الطلب" },
  cancelled: { en: "Order cancelled", ar: "إلغاء طلب" },
  low_stock: { en: "Low stock", ar: "مخزون منخفض" },
  out_of_stock: { en: "Out of stock", ar: "نفاد المخزون" },
};
const CHANNEL_LABEL: Record<AdminChannel, Bi> = {
  in_app: { en: "Dashboard", ar: "لوحة التحكم" },
  push: { en: "Browser push", ar: "إشعارات المتصفح" },
  email: { en: "Email", ar: "البريد الإلكتروني" },
};
const DELIVERY_STATUS: Record<string, Bi> = {
  pending: { en: "Waiting / will retry", ar: "بالانتظار / ستُعاد المحاولة" },
  sending: { en: "Sending", ar: "جارٍ الإرسال" },
  sent: { en: "Sent", ar: "تم الإرسال" },
  failed: { en: "Failed", ar: "فشل" },
  skipped: { en: "Not sent", ar: "لم يُرسل" },
};
const DELIVERY_CHANNEL: Record<string, Bi> = {
  push: { en: "Browser push", ar: "إشعار المتصفح" },
  email_admin: { en: "Email to you", ar: "بريد إليك" },
  email_customer: { en: "Email to customer", ar: "بريد إلى العميل" },
  whatsapp: { en: "WhatsApp", ar: "واتساب" },
};

function NotificationsPage() {
  const { tr } = useLang();
  const { tab } = Route.useSearch();
  const tabClass = "rounded-full px-4 py-1.5 text-sm";
  const active = "bg-primary text-primary-foreground";
  const idle = "bg-secondary text-secondary-foreground hover:bg-accent";
  return (
    <>
      <PageHeader title={tr("Notifications", "الإشعارات")} hint={tr("Every alert about orders and stock, and how you and your customers are notified.", "كل التنبيهات عن الطلبات والمخزون، وطريقة إشعارك وإشعار عملائك.")} />
      <nav className="mb-6 flex gap-2" aria-label={tr("Notification sections", "أقسام الإشعارات")}>
        <Link to="/admin/notifications" className={`${tabClass} ${tab ? idle : active}`}>{tr("History", "السجل")}</Link>
        <Link to="/admin/notifications" search={{ tab: "settings" }} className={`${tabClass} ${tab ? active : idle}`}>{tr("Settings", "الإعدادات")}</Link>
      </nav>
      {tab === "settings" ? <Settings /> : <History />}
    </>
  );
}

function History() {
  const { tr } = useLang();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [limit, setLimit] = useState(30);
  const list = useQuery({ queryKey: ["admin", "notifications", "list", { unreadOnly, limit }], queryFn: () => fetchNotifications(limit + 1, unreadOnly), placeholderData: (prev) => prev });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] });
  const act = useMutation({
    mutationFn: (job: () => Promise<void>) => job(),
    onSuccess: refresh,
    onError: () => toast.error(tr("The change was not saved. Check your internet connection and try again.", "لم يُحفظ التغيير. تحقق من اتصال الإنترنت وحاول مرة أخرى.")),
  });

  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError retry={() => void list.refetch()} />;
  const rows = list.data.slice(0, limit);
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-sm ${on ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent"}`;

  return (
    <Panel>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          <button type="button" className={pill(!unreadOnly)} aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>{tr("All", "الكل")}</button>
          <button type="button" className={pill(unreadOnly)} aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>{tr("Unread", "غير المقروءة")}</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={act.isPending} onClick={() => act.mutate(markAllRead)}><CheckCheck /> {tr("Mark all as read", "تحديد الكل كمقروء")}</Button>
          <Confirm
            trigger={<Button variant="ghost" size="sm" className="text-destructive" disabled={rows.length === 0}><Trash2 /> {tr("Clear history", "مسح السجل")}</Button>}
            title={tr("Clear the notification history?", "مسح سجل الإشعارات؟")}
            text={tr("All notifications are removed from this list. Orders and products are not affected.", "تُحذف كل الإشعارات من هذه القائمة. لا تتأثر الطلبات ولا المنتجات.")}
            confirmLabel={tr("Clear history", "مسح السجل")}
            onConfirm={() => act.mutate(clearNotifications)}
          />
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">{unreadOnly ? tr("Nothing unread.", "لا يوجد شيء غير مقروء.") : tr("No notifications yet. New orders will appear here.", "لا توجد إشعارات بعد. ستظهر الطلبات الجديدة هنا.")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((n: AdminNotification) => (
            <li key={n.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1">
              <NotificationRow n={n} onOpen={() => { if (!n.read_at) act.mutate(() => markRead(n.id)); }} />
              <div className="flex shrink-0 items-center gap-1">
                {!n.read_at && <Button variant="ghost" size="sm" onClick={() => act.mutate(() => markRead(n.id))}>{tr("Mark as read", "تحديد كمقروء")}</Button>}
                <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={tr("Delete notification", "حذف الإشعار")} onClick={() => act.mutate(() => deleteNotification(n.id))}><X /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.data.length > limit && <div className="mt-4 text-center"><Button variant="outline" onClick={() => setLimit(limit + 30)}>{tr("Show older", "عرض الأقدم")}</Button></div>}
    </Panel>
  );
}

function Settings() {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["admin", "notification-settings"], queryFn: fetchNotificationSettings });
  const [s, setS] = useState<NotificationSettings | null>(null);
  const [tools, setTools] = useState(false);
  useEffect(() => { if (settings.data) setS(settings.data); }, [settings.data]);
  const save = useMutation({
    mutationFn: saveNotificationSettings,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "notification-settings"] }),
    onError: () => toast.error(tr("The setting could not be saved.", "تعذر حفظ الإعداد.")),
  });

  if (settings.isPending || !s) return settings.isError ? <LoadError retry={() => void settings.refetch()} /> : <Loading />;
  // Every switch is saved the moment it is changed.
  const update = (next: NotificationSettings) => { setS(next); save.mutate(next); };
  const setChannel = (c: AdminChannel, enabled: boolean) => update({ ...s, admin: { ...s.admin, [c]: { ...s.admin[c], enabled } } });
  const setEvent = (c: AdminChannel, e: AdminEvent, on: boolean) => update({ ...s, admin: { ...s.admin, [c]: { ...s.admin[c], events: { ...s.admin[c].events, [e]: on } } } });
  const setCustomerEvent = (e: CustomerEvent, on: boolean) => update({ ...s, customer: { ...s.customer, events: { ...s.customer.events, [e]: on } } });
  const customerLabel = (e: CustomerEvent) => (e === "placed" ? tr("Order received", "استلام الطلب") : tr(bi(STATUS_LABEL, e).en, bi(STATUS_LABEL, e).ar));

  return (
    <div className="space-y-6">
      <DevicePanel />

      <Panel title={tr("Sound", "الصوت")} hint={tr("A short chime plays when an alert arrives while the dashboard is open.", "تُسمع نغمة قصيرة عند وصول تنبيه ولوحة التحكم مفتوحة.")}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <label className="flex items-center gap-2 text-sm"><Switch checked={s.sound.enabled} onCheckedChange={(v) => update({ ...s, sound: { ...s.sound, enabled: v } })} /> {tr("Play a sound", "تشغيل الصوت")}</label>
          <div className="flex min-w-56 flex-1 items-center gap-3 sm:max-w-sm">
            <span className="text-sm text-muted-foreground">{tr("Volume", "مستوى الصوت")}</span>
            <Slider
              dir="ltr" min={0} max={100} step={5} disabled={!s.sound.enabled} value={[Math.round(s.sound.volume * 100)]} aria-label={tr("Volume", "مستوى الصوت")}
              onValueChange={(v) => setS({ ...s, sound: { ...s.sound, volume: (v[0] ?? 0) / 100 } })}
              onValueCommit={(v) => update({ ...s, sound: { ...s.sound, volume: (v[0] ?? 0) / 100 } })}
            />
            <span className="w-10 text-sm tabular-nums" dir="ltr">{Math.round(s.sound.volume * 100)}%</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => playChime(s.sound.volume)}><Play /> {tr("Play the sound", "تجربة الصوت")}</Button>
        </div>
      </Panel>

      <Panel title={tr("Alerts for you", "تنبيهاتك")} hint={tr("Choose what you are told about, and where. Switch a whole channel off with the switch at the top of its column.", "اختر ما تُنبَّه به وأين. أوقف قناة كاملة بالمفتاح أعلى عمودها.")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[19rem] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="py-2 text-start font-normal text-muted-foreground">{tr("Event", "الحدث")}</th>
                {ADMIN_CHANNELS.map((c) => (
                  <th key={c} className="px-1 py-2 text-center text-xs font-medium sm:px-2 sm:text-sm">
                    <span className="block">{tr(CHANNEL_LABEL[c].en, CHANNEL_LABEL[c].ar)}</span>
                    <Switch className="mt-1.5" checked={s.admin[c].enabled} onCheckedChange={(v) => setChannel(c, v)} aria-label={tr(`${CHANNEL_LABEL[c].en} alerts`, `تنبيهات ${CHANNEL_LABEL[c].ar}`)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ADMIN_EVENTS.map((e) => (
                <tr key={e} className="border-b border-border/60">
                  <td className="py-2.5">{tr(EVENT_LABEL[e].en, EVENT_LABEL[e].ar)}</td>
                  {ADMIN_CHANNELS.map((c) => (
                    <td key={c} className="px-2 py-2.5 text-center">
                      <Checkbox checked={s.admin[c].events[e]} disabled={!s.admin[c].enabled} onCheckedChange={(v) => setEvent(c, e, v === true)} aria-label={`${tr(EVENT_LABEL[e].en, EVENT_LABEL[e].ar)} — ${tr(CHANNEL_LABEL[c].en, CHANNEL_LABEL[c].ar)}`} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
          <li>{tr("Browser push reaches only the devices where you pressed “Turn on push alerts”.", "إشعارات المتصفح تصل فقط إلى الأجهزة التي ضغطت فيها «تفعيل إشعارات المتصفح».")}</li>
          <li>{tr("Emails go to the project owner, at the address the owner signs in to Lovable with. A different address needs your own email domain.", "تُرسل الرسائل إلى مالك المشروع على العنوان الذي يسجّل به الدخول إلى Lovable. استخدام عنوان آخر يتطلب نطاق بريد خاصًا بك.")}</li>
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span>{tr("Language of emails to you:", "لغة الرسائل المرسلة إليك:")}</span>
          {(["en", "ar"] as const).map((l) => (
            <Button key={l} size="sm" variant={s.language === l ? "default" : "outline"} aria-pressed={s.language === l} onClick={() => update({ ...s, language: l })}>{l === "en" ? "English" : "العربية"}</Button>
          ))}
        </div>
      </Panel>

      <Panel title={tr("Updates for customers", "تحديثات العملاء")} hint={tr("Customers are told about their order in the language they ordered in.", "يُبلَّغ العملاء بطلبهم باللغة التي طلبوا بها.")}>
        <p className="text-sm font-medium">{tr("Tell customers when their order is:", "إبلاغ العملاء عندما يصبح طلبهم:")}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {CUSTOMER_EVENTS.map((e) => (
            <label key={e} className="flex items-center gap-2 text-sm"><Checkbox checked={s.customer.events[e]} onCheckedChange={(v) => setCustomerEvent(e, v === true)} /> {customerLabel(e)}</label>
          ))}
        </div>
        <p className="mt-5 text-sm font-medium">{tr("Channels", "القنوات")}</p>
        <ul className="mt-2 divide-y divide-border text-sm">
          <ChannelLine on label={tr("Order page", "صفحة الطلب")} note={tr("Always on: the customer's order page shows the current status and updates by itself.", "مفعّلة دائمًا: صفحة الطلب تعرض الحالة الحالية وتتحدث تلقائيًا.")} />
          <ChannelLine
            on={s.customer.push.enabled} onChange={(v) => update({ ...s, customer: { ...s.customer, push: { enabled: v } } })}
            label={tr("Browser push", "إشعارات المتصفح")} note={tr("Customers can press “Notify me” on their order page to get updates on that device.", "يمكن للعميل الضغط على «أبلغني» في صفحة طلبه لتصله التحديثات على ذلك الجهاز.")}
          />
          <ChannelLine
            on={CUSTOMER_EMAIL_READY && s.customer.email.enabled} {...(CUSTOMER_EMAIL_READY ? { onChange: (v: boolean) => update({ ...s, customer: { ...s.customer, email: { enabled: v } } }) } : {})}
            label={tr("Email", "البريد الإلكتروني")} note={CUSTOMER_EMAIL_READY ? tr("Sent to the email the customer typed at checkout.", "يُرسل إلى البريد الذي كتبه العميل عند الطلب.") : tr("Not available yet: emails to customers need your own email domain to be set up first. Nothing is sent until then.", "غير متاح بعد: رسائل العملاء تتطلب إعداد نطاق بريد خاص بك أولًا. لا يُرسل شيء قبل ذلك.")}
          />
          <ChannelLine
            on={WHATSAPP_READY && s.customer.whatsapp.enabled}
            label={tr("WhatsApp", "واتساب")} note={tr("Not connected yet: it needs an official WhatsApp Business account and approved message templates. Nothing is sent until then.", "غير متصل بعد: يتطلب حساب واتساب للأعمال رسميًا وقوالب رسائل معتمدة. لا يُرسل شيء قبل ذلك.")}
          />
        </ul>
        <p className="mt-4 rounded-md bg-accent p-3 text-xs" dir={lang === "ar" ? "rtl" : "ltr"}>
          {tr("Example:", "مثال:")} {customerText("status_change", { order_number: "JA-1001", status: "preparing" }, lang).body}
        </p>
      </Panel>

      <div className="rounded-md border border-border bg-card">
        <button type="button" aria-expanded={tools} onClick={() => setTools(!tools)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start">
          <span><span className="block text-lg text-primary">{tr("Check that alerts work", "التأكد من عمل التنبيهات")}</span><span className="block text-sm text-muted-foreground">{tr("Send yourself a test and see what was sent.", "أرسل لنفسك تجربة واطّلع على ما أُرسل.")}</span></span>
          <ChevronDown className={`size-4 shrink-0 transition-transform ${tools ? "rotate-180" : ""}`} />
        </button>
      </div>
      {tools && <><TestPanel /><DeliveryLog /></>}
    </div>
  );
}

function ChannelLine({ on, onChange, label, note }: { on: boolean; onChange?: (v: boolean) => void; label: string; note: string }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-3">
      <Switch checked={on} disabled={!onChange} {...(onChange ? { onCheckedChange: onChange } : {})} aria-label={label} className="mt-0.5" />
      <span className="min-w-0"><span className="block font-medium">{label}</span><span className="block text-muted-foreground">{note}</span></span>
    </li>
  );
}

function DevicePanel() {
  const { tr, lang } = useLang();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useServerFn(getPushKey);
  const register = useServerFn(registerAdminDevice);
  const unregister = useServerFn(unregisterDevice);
  useEffect(() => { void pushState().then(setState); }, []);

  async function turnOn() {
    setBusy(true);
    const result = await enablePush(async () => (await key()).key, async (r) => (await register({ data: { ...r, lang } })).ok);
    setBusy(false);
    if (result === "registered") toast.success(tr("Push alerts are on for this device.", "تم تفعيل إشعارات المتصفح على هذا الجهاز."));
    else if (result === "failed") toast.error(tr("Push alerts could not be turned on. Please try again.", "تعذر تفعيل الإشعارات. حاول مرة أخرى."));
    setState(await pushState());
  }
  async function turnOff() {
    setBusy(true);
    const endpoint = await disablePush();
    if (endpoint) await unregister({ data: { endpoint } }).catch(() => undefined);
    setBusy(false);
    setState(await pushState());
  }

  const note: Record<PushState, string> = {
    on: tr("On. This device gets an alert for new orders even when the dashboard is closed.", "مفعّلة. يصل هذا الجهاز تنبيه بالطلبات الجديدة حتى ولوحة التحكم مغلقة."),
    off: tr("Off on this device. Press the button, then choose “Allow” when your browser asks.", "غير مفعّلة على هذا الجهاز. اضغط الزر ثم اختر «السماح» عندما يسألك المتصفح."),
    denied: tr("Blocked in this browser. Open the site settings (the icon next to the address bar), set Notifications to “Allow”, then reload this page.", "محظورة في هذا المتصفح. افتح إعدادات الموقع (الأيقونة بجانب شريط العنوان) واجعل الإشعارات «مسموحة»، ثم أعد تحميل الصفحة."),
    "in-frame": tr("Browsers do not ask for permission inside this preview. Open the dashboard in its own tab, or use the published site, and turn it on there.", "المتصفحات لا تطلب الإذن داخل هذه المعاينة. افتح لوحة التحكم في تبويب مستقل أو استخدم الموقع المنشور وفعّلها هناك."),
    unsupported: tr("This browser does not support push alerts. On an iPhone or iPad, first add the site to the Home Screen and open it from there.", "هذا المتصفح لا يدعم الإشعارات. على iPhone أو iPad أضف الموقع إلى الشاشة الرئيسية أولًا وافتحه من هناك."),
  };

  return (
    <Panel title={tr("Push alerts on this device", "إشعارات المتصفح على هذا الجهاز")} hint={tr("Get an alert on this phone or computer even when the dashboard is closed. Each device is turned on separately, and your browser will ask for permission.", "استلم تنبيهًا على هذا الهاتف أو الحاسوب حتى ولوحة التحكم مغلقة. يُفعَّل كل جهاز على حدة، وسيطلب المتصفح إذنك.")}>
      {state === null ? (
        <p className="text-sm text-muted-foreground">{tr("Checking this browser…", "جارٍ فحص المتصفح…")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <p className="min-w-0 flex-1 basis-64 text-sm" role="status">{note[state]}</p>
          {state === "off" && <Button disabled={busy} onClick={() => void turnOn()}>{busy ? <Loader2 className="animate-spin" /> : <BellRing />} {tr("Turn on push alerts", "تفعيل إشعارات المتصفح")}</Button>}
          {state === "on" && <Button variant="outline" disabled={busy} onClick={() => void turnOff()}>{busy && <Loader2 className="animate-spin" />} {tr("Turn off on this device", "إيقافها على هذا الجهاز")}</Button>}
        </div>
      )}
    </Panel>
  );
}

function TestPanel() {
  const { tr, lang } = useLang();
  const send = useServerFn(testNotification);
  const [results, setResults] = useState<Partial<Record<AdminChannel, { ok: boolean; text: string }>>>({});
  const test = useMutation({
    mutationFn: async (channel: AdminChannel) => ({ channel, result: await send({ data: { channel, lang } }) }),
    onSuccess: ({ channel, result }) => {
      const text = result.ok
        ? channel === "in_app" ? tr("Sent. It appears in the bell and the history within a moment.", "تم الإرسال. يظهر في الجرس والسجل خلال لحظات.")
          : channel === "push" ? tr("Sent to your device. If nothing appears, check that your computer or phone allows notifications from the browser.", "أُرسل إلى جهازك. إن لم يظهر شيء فتأكد أن جهازك يسمح بإشعارات المتصفح.")
          : tr("Sent to the project owner's email.", "أُرسل إلى بريد مالك المشروع.")
        : result.detail === "NO_DEVICE" ? tr("No device is turned on for your account. Turn on push alerts on this device first.", "لا يوجد جهاز مفعّل لحسابك. فعّل إشعارات المتصفح على هذا الجهاز أولًا.")
        : `${tr("Not sent:", "لم يُرسل:")} ${result.detail}`;
      setResults((r) => ({ ...r, [channel]: { ok: result.ok, text } }));
    },
    onError: (_e, channel) => setResults((r) => ({ ...r, [channel]: { ok: false, text: tr("The test could not be sent.", "تعذر إرسال التجربة.") } })),
  });
  return (
    <Panel title={tr("Test delivery", "تجربة الإرسال")} hint={tr("Send yourself a real test through each channel to check it works.", "أرسل لنفسك تجربة حقيقية عبر كل قناة للتأكد من عملها.")}>
      <ul className="space-y-3">
        {ADMIN_CHANNELS.map((c) => (
          <li key={c} className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate(c)}>
              {test.isPending && test.variables === c && <Loader2 className="animate-spin" />} {tr(`Test: ${CHANNEL_LABEL[c].en}`, `تجربة: ${CHANNEL_LABEL[c].ar}`)}
            </Button>
            {results[c] && <span role="status" className={`min-w-0 flex-1 basis-56 text-sm ${results[c].ok ? "text-forest" : "text-destructive"}`}>{results[c].text}</span>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function DeliveryLog() {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const flush = useServerFn(flushNotifications);
  const log = useQuery({ queryKey: ["admin", "notifications", "deliveries"], queryFn: fetchDeliveries });
  const retry = useMutation({
    mutationFn: () => flush(),
    onSuccess: async (r) => {
      toast.success(tr(`Sent ${r.sent}, still waiting ${r.retrying}, failed ${r.failed}.`, `أُرسل ${r.sent}، بالانتظار ${r.retrying}، فشل ${r.failed}.`));
      await queryClient.invalidateQueries({ queryKey: ["admin", "notifications", "deliveries"] });
    },
    onError: () => toast.error(tr("Sending could not be started.", "تعذر بدء الإرسال.")),
  });
  const label = (map: Record<string, Bi>, key: string) => tr(bi(map, key).en, bi(map, key).ar);
  return (
    <Panel title={tr("Delivery log", "سجل الإرسال")} hint={tr("The latest push alerts and emails. One that fails is tried again automatically, up to six times over about nine hours.", "أحدث الإشعارات والرسائل المرسلة. ما يفشل تُعاد محاولته تلقائيًا حتى ست مرات خلال نحو تسع ساعات.")}>
      <Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => retry.mutate()}>{retry.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {tr("Send waiting ones now", "إرسال المنتظر الآن")}</Button>
      {log.isPending ? <Loading /> : log.isError ? <div className="mt-4"><LoadError retry={() => void log.refetch()} /></div> : log.data.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{tr("Nothing has been sent yet.", "لم يُرسل شيء بعد.")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead><tr className="border-b border-border text-start text-muted-foreground">
              <th className="py-2 text-start font-normal">{tr("When", "الوقت")}</th><th className="py-2 text-start font-normal">{tr("What", "الحدث")}</th>
              <th className="py-2 text-start font-normal">{tr("Channel", "القناة")}</th><th className="py-2 text-start font-normal">{tr("Result", "النتيجة")}</th>
            </tr></thead>
            <tbody>
              {log.data.map((d) => (
                <tr key={d.id} className="border-b border-border/60 align-top">
                  <td className="py-2 whitespace-nowrap">{dateTime(d.created_at, lang)}</td>
                  <td className="py-2">{(d.audience === "admin" ? adminText(d.kind, d.payload, lang) : customerText(d.kind, d.payload, lang)).title}</td>
                  <td className="py-2 whitespace-nowrap">{label(DELIVERY_CHANNEL, d.channel)}</td>
                  <td className="py-2">
                    <span className={d.status === "sent" ? "text-forest" : d.status === "failed" ? "text-destructive" : ""}>{label(DELIVERY_STATUS, d.status)}</span>
                    {d.attempts > 1 && <span className="text-muted-foreground"> · {tr(`${d.attempts} tries`, `${d.attempts} محاولات`)}</span>}
                    {d.last_error && d.status !== "sent" && <span className="block text-xs break-words text-muted-foreground" dir="ltr">{d.last_error}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
