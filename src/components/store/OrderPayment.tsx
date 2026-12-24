import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CreditCard, Loader2 } from "lucide-react";
import { checkOrderPayment, payOrder } from "@/lib/ziina.functions";
import { useLang } from "@/lib/i18n";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";

/**
 * The card payment of one order. What it shows always comes from the server, which asks Ziina itself:
 * the "pay" hint in the page address only chooses the wording while nothing is paid.
 */
type Props = { token: string; total: number; paid: boolean; hint: string | undefined; orderNumber: string; whatsapp: string | null };

export function OrderPayment({ token, total, paid, hint, orderNumber, whatsapp }: Props) {
  const { tr, lang } = useLang();
  const router = useRouter();
  const check = useServerFn(checkOrderPayment);
  const pay = useServerFn(payOrder);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<{ text: string; help: boolean } | null>(null);

  const status = useQuery({
    queryKey: ["order-payment", token],
    queryFn: () => check({ data: { token } }),
    enabled: !paid,
    staleTime: 0,
    refetchInterval: (q) => {
      const s = q.state.data?.state;
      if (s === "processing") return 4000;
      // Just back from a successful payment: Ziina may need a few seconds to finish it.
      return s === "awaiting" && hint === "success" && q.state.dataUpdateCount < 15 ? 3000 : false;
    },
  });
  const state = paid ? "paid" : status.data?.state;
  const found = status.data?.state;
  useEffect(() => {
    if (!paid && found === "paid") void router.invalidate();
  }, [paid, found, router]);

  const start = useMutation({
    mutationFn: () => pay({ data: { token } }),
    onMutate: () => setProblem(null),
    onSuccess: (result) => {
      if (result.ok) {
        setLeaving(true);
        window.location.assign(result.url);
        return;
      }
      if (result.error === "PAID" || result.error === "PROCESSING") {
        void status.refetch();
        return;
      }
      if (result.error === "BUSY") {
        setProblem({ help: false, text: tr("A payment is already being opened for this order. Please wait a minute, then try again.", "يجري فتح عملية دفع لهذا الطلب. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.") });
        return;
      }
      const text: Record<string, string> = {
        SHOP_ACCOUNT: tr("Card payment is not working on our side right now. Your order is saved and you have not been charged. Please contact us so we can help.", "الدفع بالبطاقة متعطل لدينا حاليًا. طلبكم محفوظ ولم يتم خصم أي مبلغ. يرجى التواصل معنا لمساعدتكم."),
        UNAVAILABLE: tr("Card payment is not available right now. Please contact us.", "الدفع بالبطاقة غير متاح حاليًا. يرجى التواصل معنا."),
        NOT_PAYABLE: tr("This order can no longer be paid online. Please contact us.", "لم يعد بالإمكان دفع هذا الطلب إلكترونيًا. يرجى التواصل معنا."),
      };
      setProblem({ help: true, text: text[result.error] ?? tr("The payment page could not be opened. Please try again, or contact us if it keeps happening.", "تعذر فتح صفحة الدفع. حاولوا مرة أخرى، أو تواصلوا معنا إذا تكرر ذلك.") });
    },
    onError: () => setProblem({ help: false, text: tr("The payment page could not be opened. Check your internet connection and try again.", "تعذر فتح صفحة الدفع. تحققوا من اتصال الإنترنت وحاولوا مرة أخرى.") }),
  });

  // Phones can bring this page back exactly as it was left when the customer presses Back on Ziina's page.
  const { reset } = start;
  const { refetch } = status;
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setLeaving(false);
      reset();
      void refetch();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [reset, refetch]);

  const box = "mt-8 rounded-md border p-5 text-center sm:p-6";
  if (leaving) {
    return (
      <div className={`${box} border-border bg-card`} role="status">
        <Loader2 className="mx-auto size-8 animate-spin text-primary" />
        <p className="mt-3 font-medium">{tr("Taking you to Ziina's secure payment page…", "جارٍ نقلكم إلى صفحة الدفع الآمنة لدى Ziina…")}</p>
      </div>
    );
  }
  if (state === "paid") {
    return (
      <div className={`${box} border-forest/40 bg-card`} role="status">
        <CheckCircle2 className="mx-auto size-8 text-forest" />
        <p className="mt-3 font-medium text-forest">{tr("Payment received. Thank you!", "تم استلام الدفع. شكرًا لكم!")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{tr("Amount paid:", "المبلغ المدفوع:")} {money(total, lang)}</p>
      </div>
    );
  }
  if (status.isPending) {
    return (
      <div className={`${box} border-border bg-card`} role="status">
        <Loader2 className="mx-auto size-8 animate-spin text-primary" />
        <p className="mt-3 font-medium">{tr("Checking your payment…", "جارٍ التحقق من الدفع…")}</p>
      </div>
    );
  }
  if (status.isError) {
    return (
      <div className={`${box} border-border bg-card`} role="alert">
        <p className="font-medium">{tr("We could not check your payment just now.", "تعذر التحقق من الدفع الآن.")}</p>
        <Button className="mt-4" variant="outline" onClick={() => void status.refetch()}>{tr("Check again", "تحقق مرة أخرى")}</Button>
      </div>
    );
  }
  if (state === "processing") {
    return (
      <div className={`${box} border-border bg-card`} role="status">
        <Loader2 className="mx-auto size-8 animate-spin text-primary" />
        <p className="mt-3 font-medium">{tr("Your payment is being processed.", "جارٍ معالجة الدفع.")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{tr("Please keep this page open. It updates by itself.", "يرجى إبقاء هذه الصفحة مفتوحة. تتحدث تلقائيًا.")}</p>
      </div>
    );
  }
  if (state === "review") {
    return (
      <div className={`${box} border-border bg-card`} role="alert">
        <p className="font-medium">{tr("We received a payment that we need to check. We will contact you shortly.", "استلمنا دفعة تحتاج إلى مراجعة. سنتواصل معكم قريبًا.")}</p>
      </div>
    );
  }

  const waitingForZiina = state === "awaiting" && hint === "success" && status.isFetching;
  const message =
    state === "failed" || hint === "failed"
      ? tr("The payment did not go through. Your order is saved, and you can try again.", "لم تتم عملية الدفع. طلبكم محفوظ ويمكنكم المحاولة مرة أخرى.")
      : state === "cancelled" || hint === "cancelled"
        ? tr("The payment was cancelled. Your order is saved, and you can pay when you are ready.", "تم إلغاء عملية الدفع. طلبكم محفوظ ويمكنكم الدفع عندما تكونون جاهزين.")
        : hint === "success"
          ? tr("We have not received your payment yet.", "لم نستلم الدفع بعد.")
          : tr("This order is not paid yet. Pay by card to confirm it.", "هذا الطلب غير مدفوع بعد. ادفعوا بالبطاقة لتأكيده.");
  const retry = state === "failed" || state === "cancelled" || hint === "failed" || hint === "cancelled";
  return (
    <div className={`${box} border-gold bg-gold/15`} aria-live="polite">
      <p className="font-medium text-primary">{message}</p>
      {status.data?.available === false ? (
        <p className="mt-2 text-sm text-destructive">{tr("Card payment is not available right now. Please contact us.", "الدفع بالبطاقة غير متاح حاليًا. يرجى التواصل معنا.")}</p>
      ) : (
        <>
          <Button size="lg" className="mt-4 h-12 text-base" disabled={start.isPending || waitingForZiina} onClick={() => start.mutate()}>
            {start.isPending || waitingForZiina ? <Loader2 className="animate-spin" /> : <CreditCard />}
            {retry || problem ? tr("Try again", "حاول مرة أخرى") : tr("Pay now", "ادفع الآن")} — {money(total, lang)}
          </Button>
          {problem && (
            <div className="mt-4 text-sm" role="alert">
              <p className="font-medium text-destructive">{problem.text}</p>
              {problem.help && whatsapp && (
                <Button asChild variant="outline" className="mt-3">
                  <a href={`${whatsapp}?text=${encodeURIComponent(orderNumber)}`} target="_blank" rel="noreferrer">{tr("Message us on WhatsApp", "راسلونا على واتساب")}</a>
                </Button>
              )}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{tr("You pay on Ziina's secure page. Trying again never creates a second order.", "يتم الدفع في صفحة Ziina الآمنة. إعادة المحاولة لا تنشئ طلبًا ثانيًا.")}</p>
        </>
      )}
    </div>
  );
}
