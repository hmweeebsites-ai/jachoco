import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useLang } from "@/lib/i18n";
import { removeImage, uploadImage } from "@/lib/admin";
import { PAYMENT_STATUS_LABEL, STATUS_LABEL, bi } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function PageHeader({ title, hint, actions }: { title: string; hint: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl text-primary">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{hint}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, hint, children, className }: { title?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-md border border-border bg-card p-5 ${className ?? ""}`}>
      {title && <h2 className="text-xl text-primary">{title}</h2>}
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className={title || hint ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

type FieldProps = {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  dir?: "ltr" | "rtl";
  rows?: number;
  maxLength?: number;
  placeholder?: string;
};

export function Field({ label, hint, value, onChange, type, dir, rows, maxLength, placeholder }: FieldProps) {
  const shared = { value, dir, maxLength: maxLength ?? (rows ? 2000 : 200), placeholder, className: "mt-1.5 bg-background" };
  return (
    <label className="block">
      <Label asChild><span>{label}</span></Label>
      {rows ? (
        <Textarea rows={rows} {...shared} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input type={type ?? "text"} {...(type === "number" ? { min: 0, step: "any", inputMode: "decimal" as const } : {})} {...shared} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** English and Arabic versions of the same text, side by side. */
export function BiField({ label, hint, en, ar, onEn, onAr, rows }: { label: string; hint?: string; en: string; ar: string; onEn: (v: string) => void; onAr: (v: string) => void; rows?: number }) {
  const { tr } = useLang();
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`${label} — ${tr("English", "الإنجليزية")}`} value={en} onChange={onEn} dir="ltr" {...(rows ? { rows } : {})} />
        <Field label={`${label} — ${tr("Arabic", "العربية")}`} value={ar} onChange={onAr} dir="rtl" {...(rows ? { rows } : {})} />
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Confirm({ trigger, title, text, confirmLabel, onConfirm }: { trigger: ReactNode; title: string; text: string; confirmLabel: string; onConfirm: () => void }) {
  const { tr } = useLang();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tr("Cancel", "إلغاء")}</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** One picture with upload, replace and delete. */
export function ImageField({ label, hint, url, folder, onChange }: { label: string; hint?: string; url: string | null; folder: string; onChange: (url: string | null) => void }) {
  const { tr } = useLang();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const next = await uploadImage(file, folder);
      await removeImage(url);
      onChange(next);
    } catch (e) {
      toast.error(uploadErrorText(e, tr));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <Label asChild><span>{label}</span></Label>
      <div className="mt-1.5 flex items-center gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
          {url ? <img src={url} alt="" className="h-full w-full object-contain" /> : <ImagePlus className="size-6 text-muted-foreground" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            {busy && <Loader2 className="animate-spin" />} {url ? tr("Replace image", "استبدال الصورة") : tr("Upload image", "رفع صورة")}
          </Button>
          {url && (
            <Button type="button" variant="ghost" className="text-destructive" disabled={busy} onClick={() => { void removeImage(url); onChange(null); }}>
              <Trash2 /> {tr("Delete", "حذف")}
            </Button>
          )}
        </div>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function uploadErrorText(e: unknown, tr: (en: string, ar: string) => string): string {
  const code = e instanceof Error ? e.message : "";
  if (code === "TYPE") return tr("Please choose a JPG, PNG or WebP image.", "يرجى اختيار صورة بصيغة JPG أو PNG أو WebP.");
  if (code === "SIZE") return tr("The image is larger than 8 MB.", "حجم الصورة أكبر من 8 ميغابايت.");
  return tr("The image could not be uploaded.", "تعذر رفع الصورة.");
}

const STATUS_TONE: Record<string, string> = {
  new: "bg-gold/30 text-burgundy-deep",
  confirmed: "bg-accent text-accent-foreground",
  preparing: "bg-accent text-accent-foreground",
  out_for_delivery: "bg-chocolate/15 text-chocolate",
  delivered: "bg-forest/15 text-forest",
  cancelled: "bg-muted text-muted-foreground line-through",
  unpaid: "bg-destructive/10 text-destructive",
  paid: "bg-forest/15 text-forest",
  refunded: "bg-muted text-muted-foreground",
};

export function StatusBadge({ kind, value }: { kind: "order" | "payment"; value: string }) {
  const { tr } = useLang();
  const label = bi(kind === "order" ? STATUS_LABEL : PAYMENT_STATUS_LABEL, value);
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[value] ?? "bg-muted"}`}>{tr(label.en, label.ar)}</span>;
}

export function Loading() {
  return (
    <div className="flex justify-center py-16 text-muted-foreground">
      <Loader2 className="size-6 animate-spin" />
    </div>
  );
}

export function LoadError({ retry }: { retry: () => void }) {
  const { tr } = useLang();
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/5 p-6 text-center">
      <p className="text-destructive">{tr("This could not be loaded. Check your internet connection and try again.", "تعذر التحميل. تحقق من اتصال الإنترنت وحاول مرة أخرى.")}</p>
      <Button variant="outline" className="mt-3" onClick={retry}>{tr("Try again", "حاول مرة أخرى")}</Button>
    </div>
  );
}
