import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { readPending, type PendingOrder } from "@/lib/pending-order";
import { Button } from "@/components/ui/button";

/** On an empty cart: the way back to an order that is saved but not paid yet. */
export function PendingOrderNotice() {
  const { tr } = useLang();
  const [pending, setPending] = useState<PendingOrder | null>(null);
  useEffect(() => setPending(readPending()), []);
  if (!pending?.token) return null;
  return (
    <div className="mx-auto mt-6 max-w-md rounded-md border border-gold bg-gold/15 p-4 text-sm">
      <p className="font-medium text-primary">
        {tr("Your order is saved but not paid yet.", "طلبكم محفوظ ولم يُدفع بعد.")} <span dir="ltr">{pending.orderNumber}</span>
      </p>
      <Button asChild className="mt-3">
        <Link to="/order/$token" params={{ token: pending.token }}>{tr("Complete payment", "إتمام الدفع")}</Link>
      </Button>
    </div>
  );
}
