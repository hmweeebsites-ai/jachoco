import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { X } from "lucide-react";
import bear from "@/assets/aj-bear.webp.asset.json";
import { useLang } from "@/lib/i18n";
import { useCart } from "@/lib/cart";

export const BEAR_URL = bear.url;

type Message = { id: string; en: string; ar: string };
const MESSAGES = {
  welcome: { id: "welcome", en: "Hello! Welcome to JA Chocolicious.", ar: "أهلًا بكم في JA Chocolicious!" },
  browse: { id: "browse", en: "Take your time. Tap any box to see it up close.", ar: "خذوا وقتكم، واضغطوا على أي علبة لرؤيتها عن قرب." },
  product: { id: "product", en: "Lovely choice! Add it to your cart when you are ready.", ar: "اختيار جميل! أضيفوه إلى السلة متى شئتم." },
  waiting: { id: "waiting", en: "Your cart is waiting. Ready to complete your order?", ar: "سلتكم بانتظاركم. هل نكمل الطلب؟" },
  cart: { id: "cart", en: "Almost there! Go to checkout to complete your order.", ar: "اقتربنا! انتقلوا إلى إتمام الطلب لإكماله." },
  checkout: { id: "checkout", en: "Just a few details and your order is on its way.", ar: "بضع بيانات فقط ويصبح طلبكم في الطريق." },
  thanks: { id: "thanks", en: "Thank you! We are preparing your order with care.", ar: "شكرًا لكم! نحضّر طلبكم بكل عناية." },
} satisfies Record<string, Message>;

/** What the bear can say on a page, most relevant first. */
export function bearMessages(path: string, hasItems: boolean): Message[] {
  if (path === "/") return hasItems ? [MESSAGES.welcome, MESSAGES.waiting] : [MESSAGES.welcome];
  if (path.startsWith("/shop")) return hasItems ? [MESSAGES.browse, MESSAGES.waiting] : [MESSAGES.browse];
  if (path.startsWith("/product/")) return [MESSAGES.product];
  if (path.startsWith("/cart")) return hasItems ? [MESSAGES.cart] : [];
  if (path.startsWith("/checkout")) return hasItems ? [MESSAGES.checkout] : [];
  if (path.startsWith("/order/")) return [MESSAGES.thanks];
  return [];
}

const SEEN_KEY = "aj_bear_seen";
function readSeen(): string[] {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** The JA Chocolicious Bear: sits in the corner of the store and says a short, friendly line now and then. */
export function Mascot() {
  const { tr } = useLang();
  const { count, ready } = useCart();
  const path = useLocation({ select: (l) => l.pathname });
  const hasItems = ready && count > 0;
  const [bubble, setBubble] = useState<Message | null>(null);
  const [waving, setWaving] = useState(false);

  // Each line is said once per visit, shortly after the page opens, then tucks itself away.
  useEffect(() => {
    setBubble(null);
    if (!ready) return;
    const seen = readSeen();
    const next = bearMessages(path, hasItems).find((m) => !seen.includes(m.id));
    if (!next) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const show = setTimeout(() => {
      try {
        sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, next.id]));
      } catch {
        // Private browsing: the bear simply greets again next time.
      }
      setBubble(next);
      setWaving(true);
      hide = setTimeout(() => setBubble(null), 8000);
    }, 1800);
    return () => {
      clearTimeout(show);
      if (hide) clearTimeout(hide);
    };
  }, [path, ready, hasItems]);

  const fallback = bearMessages(path, hasItems)[0] ?? MESSAGES.welcome;

  return (
    <div className="pointer-events-none fixed bottom-3 start-3 z-30 flex items-end gap-2 sm:bottom-4 sm:start-4">
      <button
        type="button"
        className="pointer-events-auto shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        aria-label={tr("JA Chocolicious Bear: show a message", "دبدوب JA Chocolicious: عرض رسالة")}
        aria-expanded={bubble !== null}
        onClick={() => {
          setWaving(true);
          setBubble((b) => (b ? null : fallback));
        }}
      >
        <span className="aj-bear block">
          <img
            src={BEAR_URL}
            alt=""
            width={446}
            height={480}
            draggable={false}
            onAnimationEnd={() => setWaving(false)}
            className={`h-16 w-auto drop-shadow-md sm:h-20 ${waving ? "aj-bear-wave" : ""}`}
          />
        </span>
      </button>
      <div role="status" aria-live="polite" className="mb-6 sm:mb-8">
        {bubble && (
          <div className="aj-bubble pointer-events-auto relative max-w-[13.5rem] rounded-2xl rounded-es-sm border border-border bg-card py-2.5 ps-3.5 pe-8 text-sm leading-snug text-foreground shadow-soft">
            {tr(bubble.en, bubble.ar)}
            <button type="button" className="absolute top-1 end-1 p-1 text-muted-foreground hover:text-primary" aria-label={tr("Close message", "إغلاق الرسالة")} onClick={() => setBubble(null)}>
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
