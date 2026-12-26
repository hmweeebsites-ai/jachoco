import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, Check, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useAdminPush } from "@/lib/admin-push";
import { testNotification } from "@/lib/notify.functions";
import type { PushState } from "@/lib/push";
import { useLang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/admin/ui";

function isIphone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** The owner's "Enable Phone Notifications" button for the device in use, with the set-up steps. */
export function PhoneAlerts({ className }: { className?: string }) {
  const { tr, lang } = useLang();
  const { state, busy, enable, disable } = useAdminPush();
  const send = useServerFn(testNotification);
  const [testing, setTesting] = useState(false);

  async function turnOn() {
    const result = await enable();
    if (result === "registered") toast.success(tr("Phone notifications are on for this device.", "تم تفعيل إشعارات الهاتف على هذا الجهاز."));
    else if (result === "failed") toast.error(tr("Notifications could not be turned on. Check your internet connection and try again.", "تعذر تفعيل الإشعارات. تحقق من اتصال الإنترنت وحاول مرة أخرى."));
  }

  async function test() {
    setTesting(true);
    const result = await send({ data: { channel: "push", lang } }).catch(() => null);
    setTesting(false);
    if (result?.ok) toast.success(tr("Test sent. It should appear on your device within a few seconds.", "تم إرسال التجربة. ستظهر على جهازك خلال ثوانٍ."));
    else toast.error(tr("The test was not sent. Turn notifications off and on again, then retry.", "لم تُرسل التجربة. أوقف الإشعارات ثم فعّلها من جديد وأعد المحاولة."));
  }

  if (state === null) return null;
  const iphone = isIphone();
  const note: Record<PushState, string> = {
    on: tr("On. This device is told about every new order, even when the website is closed.", "مفعّلة. يصل هذا الجهاز تنبيه بكل طلب جديد حتى والموقع مغلق."),
    off: tr("Get an alert on this device for every new order, even when the website is closed. Press the button, then choose “Allow”.", "استلم تنبيهًا على هذا الجهاز بكل طلب جديد حتى والموقع مغلق. اضغط الزر ثم اختر «السماح»."),
    denied: iphone
      ? tr("Notifications are blocked. On your iPhone open Settings → Notifications → JA Admin, allow them, then reopen this dashboard.", "الإشعارات محظورة. في iPhone افتح الإعدادات ← الإشعارات ← JA Admin واسمح بها، ثم أعد فتح لوحة التحكم.")
      : tr("Notifications are blocked. Tap the icon next to the web address, set Notifications to “Allow”, then reload this page.", "الإشعارات محظورة. اضغط الأيقونة بجانب عنوان الموقع واجعل الإشعارات «مسموحة»، ثم أعد تحميل الصفحة."),
    "in-frame": tr("This preview cannot ask for permission. Open your published website on your phone and turn notifications on there.", "لا يمكن طلب الإذن داخل هذه المعاينة. افتح موقعك المنشور على هاتفك وفعّل الإشعارات هناك."),
    unsupported: iphone
      ? tr("On iPhone, first add this dashboard to your Home Screen and open it from there (steps below).", "على iPhone أضف لوحة التحكم إلى الشاشة الرئيسية أولًا وافتحها من هناك (الخطوات أدناه).")
      : tr("This browser cannot receive notifications. Use Safari on iPhone or Chrome on Android.", "هذا المتصفح لا يستقبل الإشعارات. استخدم Safari على iPhone أو Chrome على Android."),
  };
  const iphoneSteps = [
    tr("In Safari, open your website address followed by /admin and sign in.", "في Safari افتح عنوان موقعك متبوعًا بـ ‎/admin‏ وسجّل الدخول."),
    tr("Tap the Share button, then “Add to Home Screen”, then “Add”.", "اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية» ثم «إضافة»."),
    tr("Open “JA Admin” from your Home Screen and sign in again.", "افتح «JA Admin» من الشاشة الرئيسية وسجّل الدخول مرة أخرى."),
    tr("Press “Enable Phone Notifications”, then “Allow”.", "اضغط «تفعيل إشعارات الهاتف» ثم «السماح»."),
  ];
  const androidSteps = [
    tr("In Chrome, open your website address followed by /admin and sign in.", "في Chrome افتح عنوان موقعك متبوعًا بـ ‎/admin‏ وسجّل الدخول."),
    tr("Press “Enable Phone Notifications”, then “Allow”.", "اضغط «تفعيل إشعارات الهاتف» ثم «السماح»."),
    tr("If nothing arrives, open the phone’s Settings → Apps → Chrome → Notifications and allow them.", "إن لم يصلك شيء، افتح إعدادات الهاتف ← التطبيقات ← Chrome ← الإشعارات واسمح بها."),
  ];

  return (
    <Panel className={className ?? ""} title={tr("Phone notifications", "إشعارات الهاتف")}>
      <div className="flex flex-wrap items-center gap-4">
        <p className="min-w-0 flex-1 basis-64 text-sm" role="status">{note[state]}</p>
        {state === "off" && (
          <Button className="h-11 w-full sm:w-auto" disabled={busy} onClick={() => void turnOn()}>
            {busy ? <Loader2 className="animate-spin" /> : <BellRing />} {tr("Enable Phone Notifications", "تفعيل إشعارات الهاتف")}
          </Button>
        )}
        {state === "on" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-sm font-medium text-forest"><Check className="size-4" /> {tr("Enabled", "مفعّلة")}</span>
            <Button variant="outline" size="sm" disabled={testing} onClick={() => void test()}>{testing ? <Loader2 className="animate-spin" /> : <Send />} {tr("Send a test", "إرسال تجربة")}</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void disable()}>{tr("Turn off", "إيقاف")}</Button>
          </div>
        )}
      </div>
      {state !== "on" && (
        <details className="mt-3 text-sm" {...(state === "unsupported" && iphone ? { open: true } : {})}>
          <summary className="cursor-pointer text-primary underline-offset-4 hover:underline">{tr("How to set it up on iPhone or Android", "طريقة الإعداد على iPhone أو Android")}</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {[{ name: "iPhone (iOS 16.4+)", steps: iphoneSteps }, { name: "Android", steps: androidSteps }].map((g) => (
              <div key={g.name}>
                <p className="font-medium"><bdi dir="ltr">{g.name}</bdi></p>
                <ol className="mt-1 list-decimal space-y-1 ps-5 text-muted-foreground">
                  {g.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
              </div>
            ))}
          </div>
        </details>
      )}
    </Panel>
  );
}
