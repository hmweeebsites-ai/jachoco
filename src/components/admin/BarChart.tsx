import { useLang } from "@/lib/i18n";
import { money } from "@/lib/format";

/** A simple bar chart that reads correctly in both Arabic and English. */
export function BarChart({ points }: { points: { label: string; value: number; note?: string }[] }) {
  const { lang, tr } = useLang();
  const max = Math.max(...points.map((p) => p.value), 1);
  if (points.every((p) => p.value === 0)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{tr("No sales in this period yet.", "لا توجد مبيعات في هذه الفترة بعد.")}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <div className="flex h-52 min-w-max items-end gap-1.5 sm:min-w-0">
        {points.map((p) => (
          <div key={p.label} className="flex h-full min-w-6 flex-1 flex-col items-center justify-end gap-1" title={`${p.label}: ${money(p.value, lang)}${p.note ? ` (${p.note})` : ""}`}>
            <div className="w-full rounded-t-sm bg-primary/85" style={{ height: `${Math.max((p.value / max) * 100, p.value > 0 ? 2 : 0)}%` }} />
            <span className="text-[10px] text-muted-foreground" dir="ltr">{p.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
