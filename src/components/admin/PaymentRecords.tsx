import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { checkOrderPayment } from "@/lib/ziina.functions";
import { useLang } from "@/lib/i18n";
import { dateTime, money } from "@/lib/format";
import { PAYMENT_ATTEMPT_LABEL, bi, paymentReason } from "@/lib/labels";
import { Button } from "@/components/ui/button";

const TONE: Record<string, string> = {
  paid: "bg-forest/15 text-forest",
  failed: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
  review: "bg-destructive/15 text-destructive",
};

/** The card payments recorded for one order, each kept with the order it belongs to. */
export function PaymentRecords({ orderId, token, online }: { orderId: string; token: string; online: boolean }) {
  const { tr, lang } = useLang();
  const queryClient = useQueryClient();
  const check = useServerFn(checkOrderPayment);
  const records = useQuery({
    queryKey: ["admin", "orders", "payments", orderId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("id, intent_id, amount_minor, currency, status, error_message, details, created_at, paid_at")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const recheck = useMutation({
    mutationFn: () => check({ data: { token } }),
    onSuccess: async () => {
      toast.success(tr("Checked with Ziina.", "تم التحقق مع Ziina."));
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: () => toast.error(tr("Ziina could not be reached. Check your internet connection and try again.", "تعذر الوصول إلى Ziina. تحقق من اتصال الإنترنت وحاول مرة أخرى.")),
  });

  if (records.isPending) return null;
  if (records.isError) return <p className="mb-4 text-sm text-destructive">{tr("The card payments could not be loaded.", "تعذر تحميل عمليات الدفع بالبطاقة.")}</p>;
  if (records.data.length === 0) {
    return online ? <p className="mb-4 rounded-md bg-accent px-3 py-2 text-sm">{tr("The customer has not opened the card payment page yet.", "لم يفتح العميل صفحة الدفع بالبطاقة بعد.")}</p> : null;
  }
  const detail = (d: unknown, key: string) => (typeof d === "object" && d !== null && !Array.isArray(d) ? (d as Record<string, unknown>)[key] : undefined);
  return (
    <div className="mb-5">
      <p className="text-sm font-medium">{tr("Card payments (Ziina)", "عمليات الدفع بالبطاقة (Ziina)")}</p>
      <ul className="mt-2 space-y-3">
        {records.data.map((p) => {
          const label = bi(PAYMENT_ATTEMPT_LABEL, p.status);
          const brand = detail(p.details, "card_brand");
          const last4 = detail(p.details, "card_last_four");
          const fee = detail(p.details, "fee_amount");
          return (
            <li key={p.id} className="rounded-md border border-border bg-background p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{money(p.amount_minor / 100, lang)}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[p.status] ?? "bg-gold/30 text-burgundy-deep"}`}>{tr(label.en, label.ar)}</span>
              </div>
              <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                <div><dt className="inline">{tr("Started:", "بدأت:")} </dt><dd className="inline">{dateTime(p.created_at, lang)}</dd></div>
                {p.paid_at && <div><dt className="inline">{tr("Paid:", "دُفعت:")} </dt><dd className="inline">{dateTime(p.paid_at, lang)}</dd></div>}
                {typeof last4 === "string" && last4 && <div><dt className="inline">{tr("Card:", "البطاقة:")} </dt><dd className="inline" dir="ltr">{typeof brand === "string" ? brand : ""} •••• {last4}</dd></div>}
                {typeof fee === "number" && fee > 0 && <div><dt className="inline">{tr("Ziina fee:", "رسوم Ziina:")} </dt><dd className="inline">{money(fee / 100, lang)}</dd></div>}
                {p.intent_id && <div><dt className="inline">{tr("Ziina payment ID:", "رقم العملية لدى Ziina:")} </dt><dd className="inline break-all" dir="ltr">{p.intent_id}</dd></div>}
                {p.status === "review" && p.error_message === "DUPLICATE_PAYMENT" && <div className="text-destructive">{tr("This order was already paid, so this is a second charge. Refund it in your Ziina account.", "هذا الطلب مدفوع مسبقًا، لذا فهذه دفعة ثانية. أعد المبلغ من حسابك في Ziina.")}</div>}
                {p.status === "review" && p.error_message !== "DUPLICATE_PAYMENT" && <div className="text-destructive">{tr("Ziina took a payment that does not match this order's total. Check it in your Ziina account before preparing the order.", "استلمت Ziina دفعة لا تطابق إجمالي هذا الطلب. تحقق منها في حساب Ziina قبل تحضير الطلب.")}</div>}
                {p.status === "failed" && p.error_message && <div dir="auto">{tr("Reason:", "السبب:")} {tr(...paymentReason(p.error_message))}</div>}
              </dl>
            </li>
          );
        })}
      </ul>
      <Button className="mt-3" size="sm" variant="outline" disabled={recheck.isPending} onClick={() => recheck.mutate()}>
        {recheck.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {tr("Check payment with Ziina", "التحقق من الدفع مع Ziina")}
      </Button>
    </div>
  );
}
