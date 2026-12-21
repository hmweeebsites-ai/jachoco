import { useRef, useState } from "react";
import { Download, Eye, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import type { OrderView } from "@/lib/catalog";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/lib/i18n";
import { downloadBlob } from "@/lib/csv";
import { invoiceToPdf, printPdf } from "@/lib/invoice-pdf";
import { Button } from "@/components/ui/button";
import { InvoiceSheet } from "./InvoiceSheet";

/** Download (and for the admin also view and print) the PDF invoice of one order. */
export function InvoiceActions({ order, settings, admin }: { order: OrderView; settings: SiteSettings; admin?: boolean }) {
  const { tr } = useLang();
  const sheet = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"download" | "print" | "view" | null>(null);

  async function run(action: "download" | "print" | "view") {
    if (!sheet.current) return;
    // The viewing tab is opened right away so the browser does not block it.
    const tab = action === "view" ? window.open("", "_blank") : null;
    setBusy(action);
    try {
      const blob = await invoiceToPdf(sheet.current);
      if (action === "download") downloadBlob(blob, `${order.invoice_number}.pdf`);
      else if (action === "print") printPdf(blob);
      else if (tab) tab.location.href = URL.createObjectURL(blob);
      else downloadBlob(blob, `${order.invoice_number}.pdf`);
    } catch (error) {
      console.error(error);
      tab?.close();
      toast.error(tr("The invoice could not be created. Please try again.", "تعذر إنشاء الفاتورة. حاول مرة أخرى."));
    } finally {
      setBusy(null);
    }
  }

  const icon = (action: typeof busy, Icon: typeof Download) => (busy === action ? <Loader2 className="animate-spin" /> : <Icon />);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {admin && (
          <Button variant="outline" disabled={busy !== null} onClick={() => run("view")}>
            {icon("view", Eye)} {tr("View invoice", "عرض الفاتورة")}
          </Button>
        )}
        <Button variant={admin ? "outline" : "default"} disabled={busy !== null} onClick={() => run("download")}>
          {icon("download", Download)} {tr("Download invoice (PDF)", "تحميل الفاتورة (PDF)")}
        </Button>
        {admin && (
          <Button variant="outline" disabled={busy !== null} onClick={() => run("print")}>
            {icon("print", Printer)} {tr("Print invoice", "طباعة الفاتورة")}
          </Button>
        )}
      </div>
      {/* Kept off-screen: the PDF is made from this sheet. */}
      <div className="pointer-events-none fixed top-0 -left-[10000px]" aria-hidden>
        <InvoiceSheet ref={sheet} order={order} settings={settings} />
      </div>
    </>
  );
}
