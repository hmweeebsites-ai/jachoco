import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getPushKey, registerOrderDevice } from "@/lib/notify.functions";
import { customerText } from "@/lib/notify";
import { enablePush, pushState, type PushState } from "@/lib/push";
import { STATUS_LABEL, bi } from "@/lib/labels";
import { useLang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

const STEPS = ["new", "confirmed", "preparing", "out_for_delivery", "delivered"] as const;

/** Shows where the order is, keeps it up to date while the page is open, and offers push updates on this device. */
export function OrderUpdates({ token, status, pushOffered }: { token: string; status: string; pushOffered: boolean }) {
  const { tr, lang } = useLang();
  const router = useRouter();
  const finished = status === "delivered" || status === "cancelled";

  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void router.invalidate();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [finished, router]);

  const shown = useRef(status);
  useEffect(() => {
    if (shown.current === status) return;
    shown.current = status;
    toast(customerText(status === "cancelled" ? "cancelled" : "status_change", { status }, lang).body);
  }, [status, lang]);

  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useServerFn(getPushKey);
  const register = useServerFn(registerOrderDevice);
  useEffect(() => { void pushState().then(setPush); }, []);

  async function notifyMe() {
    setBusy(true);
    const result = await enablePush(async () => (await key()).key, async (r) => (await register({ data: { token, subscription: { ...r, lang } } })).ok);
    setBusy(false);
    if (result === "registered") {
      setPush("on");
      toast.success(tr("We will notify you on this device when your order status changes.", "سنبلغكم على هذا الجهاز عند تغيّر حالة طلبكم."));
    } else if (result === "denied") setPush("denied");
    else if (result === "failed") toast.error(tr("Notifications could not be turned on. Please try again.", "تعذر تفعيل الإشعارات. حاولوا مرة أخرى."));
    else setPush(result);
  }

  const at = STEPS.indexOf(status as (typeof STEPS)[number]);
  return (
    <div className="mt-8 rounded-md border border-border bg-card p-5 sm:p-6" aria-live="polite">
      {status === "cancelled" ? (
        <p className="text-center font-medium text-destructive">{tr("This order has been cancelled.", "تم إلغاء هذا الطلب.")}</p>
      ) : (
        <ol className="grid grid-cols-5 gap-1 text-center text-xs sm:text-sm">
          {STEPS.map((step, i) => {
            const done = i <= at;
            const label = i === 0 ? tr("Received", "تم الاستلام") : tr(bi(STATUS_LABEL, step).en, bi(STATUS_LABEL, step).ar);
            return (
              <li key={step} className="min-w-0" {...(i === at ? { "aria-current": "step" as const } : {})}>
                <span className={`mx-auto flex size-7 items-center justify-center rounded-full border ${done ? "border-forest bg-forest text-cream" : "border-border bg-background text-muted-foreground"}`}>
                  {done ? <Check className="size-4" /> : i + 1}
                </span>
                <span className={`mt-1.5 block ${i === at ? "font-medium text-primary" : done ? "" : "text-muted-foreground"}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      )}
      {!finished && (
        <p className="mt-4 text-center text-xs text-muted-foreground">{tr("This page updates by itself when your order status changes.", "تتحدث هذه الصفحة تلقائيًا عند تغيّر حالة طلبكم.")}</p>
      )}
      {!finished && pushOffered && push !== null && push !== "unsupported" && push !== "in-frame" && (
        <div className="mt-4 flex flex-col items-center gap-2 border-t border-border pt-4 text-center text-sm">
          {push === "on" ? (
            <p className="text-forest">{tr("Notifications are on for this device.", "الإشعارات مفعّلة على هذا الجهاز.")}</p>
          ) : push === "denied" ? (
            <p className="text-muted-foreground">{tr("Notifications are blocked in this browser. Allow them in the site settings to get order updates.", "الإشعارات محظورة في هذا المتصفح. اسمحوا بها من إعدادات الموقع لتصلكم تحديثات الطلب.")}</p>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void notifyMe()}>{busy ? <Loader2 className="animate-spin" /> : <BellRing />} {tr("Notify me about this order", "أبلغوني بتحديثات طلبي")}</Button>
              <p className="text-xs text-muted-foreground">{tr("Your browser will ask for permission. You get a notification on this device each time the status changes.", "سيطلب المتصفح إذنكم. يصلكم إشعار على هذا الجهاز عند كل تغيّر في الحالة.")}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
