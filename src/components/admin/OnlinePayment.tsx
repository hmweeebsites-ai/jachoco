import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { connectZiinaWebhook, getPaymentSetup } from "@/lib/ziina.functions";
import { useLang } from "@/lib/i18n";
import { dateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Panel } from "@/components/admin/ui";
import { paymentReason } from "@/lib/labels";

/** Shows whether card payment is really working, and connects Ziina's payment confirmations to this website. */
export function OnlinePaymentPanel() {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const load = useServerFn(getPaymentSetup);
  const connect = useServerFn(connectZiinaWebhook);
  const [ask, setAsk] = useState(false);
  const setup = useQuery({ queryKey: ["admin", "payment-setup"], queryFn: () => load() });
  const link = useMutation({
    mutationFn: () => connect(),
    onSuccess: async (result) => {
      if (result.ok) {
        toast.success(tr("Ziina is connected.", "تم ربط Ziina."));
        await queryClient.invalidateQueries({ queryKey: ["admin", "payment-setup"] });
        return;
      }
      const text: Record<string, string> = {
        NO_KEY: tr("Add your Ziina access key first.", "أضف مفتاح الوصول الخاص بـ Ziina أولًا."),
        AUTH: tr("Ziina refused the access key. Make sure it is the right key and that it is allowed to set up payment confirmations (webhooks).", "رفضت Ziina مفتاح الوصول. تأكد أنه المفتاح الصحيح وأنه يملك صلاحية إعداد تأكيدات الدفع (webhooks)."),
      };
      toast.error(text[result.error] ?? tr("Ziina could not be connected. Please try again.", "تعذر ربط Ziina. حاول مرة أخرى."));
    },
    onError: () => toast.error(tr("Ziina could not be connected. Check your internet connection and try again.", "تعذر ربط Ziina. تحقق من اتصال الإنترنت وحاول مرة أخرى.")),
  });

  const s = setup.data;
  const Row = ({ done, children }: { done: boolean; children: React.ReactNode }) => (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
      {done ? <CheckCircle2 className="mt-0.5 size-4 text-forest" /> : <CircleAlert className="mt-0.5 size-4 text-destructive" />}
      <span>{children}</span>
    </li>
  );
  return (
    <Panel
      title={tr("Card payment (Ziina)", "الدفع بالبطاقة (Ziina)")}
      hint={tr("Customers pay by card through Ziina at checkout. An order is marked paid only after Ziina confirms the payment.", "يدفع العملاء بالبطاقة عبر Ziina عند إتمام الطلب. يُحدَّد الطلب كمدفوع فقط بعد تأكيد Ziina للدفع.")}
    >
      {setup.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : !s ? (
        <p className="text-sm text-destructive">{tr("The payment setup could not be loaded. Check your internet connection and reload the page.", "تعذر تحميل إعداد الدفع. تحقق من اتصال الإنترنت وأعد تحميل الصفحة.")}</p>
      ) : (
        <>
          <p className={`rounded-md px-3 py-2 text-sm font-medium ${s.ready && !s.accountProblem ? "bg-forest/15 text-forest" : "bg-destructive/10 text-destructive"}`}>
            {s.accountProblem
              ? tr(...paymentReason(s.accountProblem))
              : s.ready
              ? tr("Card payment is set up.", "تم إعداد الدفع بالبطاقة.")
              : tr("Card payment is not set up yet, so customers cannot place orders.", "لم يكتمل إعداد الدفع بالبطاقة، لذلك لا يستطيع العملاء إرسال الطلبات.")}
          </p>
          <ul className="mt-4 space-y-2 text-sm">
            <Row done={s.hasKey}>{s.hasKey ? tr("Ziina access key is saved.", "مفتاح الوصول الخاص بـ Ziina محفوظ.") : tr("Ziina access key is missing. Ask in the Lovable chat to add it.", "مفتاح الوصول الخاص بـ Ziina غير موجود. اطلب إضافته في محادثة Lovable.")}</Row>
            <Row done={s.webhookAt !== null}>
              {s.webhookAt
                ? `${tr("Payment confirmations are connected since", "تأكيدات الدفع مربوطة منذ")} ${dateTime(s.webhookAt, lang)}.`
                : tr("Payment confirmations are not connected yet.", "تأكيدات الدفع غير مربوطة بعد.")}
            </Row>
          </ul>
          <Button className="mt-4" variant={s.webhookAt ? "outline" : "default"} disabled={!s.hasKey || !s.hasSecret || link.isPending} onClick={() => setAsk(true)}>
            {link.isPending && <Loader2 className="animate-spin" />} {s.webhookAt ? tr("Connect again", "إعادة الربط") : tr("Connect Ziina to this website", "ربط Ziina بهذا الموقع")}
          </Button>
          <p className="mt-2 text-xs text-muted-foreground" dir="ltr">{s.webhookUrl}</p>
        </>
      )}
      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr("Connect Ziina to this website?", "ربط Ziina بهذا الموقع؟")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr(
                "Ziina sends payment confirmations to one address per account and does not show which address is set now. If your Ziina account already sends confirmations to another website or app, this replaces it. Publish the website first, so the address above exists.",
                "ترسل Ziina تأكيدات الدفع إلى عنوان واحد لكل حساب ولا تُظهر العنوان المضبوط حاليًا. إذا كان حسابك يرسل التأكيدات إلى موقع أو تطبيق آخر فسيتم استبداله. انشر الموقع أولًا ليكون العنوان أعلاه موجودًا.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("Not now", "ليس الآن")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => link.mutate()}>{tr("Connect", "ربط")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
