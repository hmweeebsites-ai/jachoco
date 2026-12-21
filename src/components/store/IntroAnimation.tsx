import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { useLang } from "@/lib/i18n";

const PIECES = Array.from({ length: 16 }, (_, i) => ({
  left: 8 + ((i * 37) % 84),
  delay: 1.45 + ((i * 0.17) % 1.5),
  size: 7 + ((i * 5) % 8),
  spin: (i % 2 === 0 ? 1 : -1) * (90 + ((i * 47) % 160)),
  gold: i % 5 === 2,
  round: i % 3 === 1,
}));

/** A short welcome: the logo is revealed, then a soft chocolate cloud rains small chocolate pieces. Plays once per visit. */
export function IntroAnimation() {
  const { tr } = useLang();
  const [done, setDone] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("aj_intro") === "1";
      sessionStorage.setItem("aj_intro", "1");
    } catch {
      // Storage can be blocked; the intro then simply plays.
    }
    if (seen) {
      setDone(true);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setDone(true), reduced ? 1300 : 4100);
    return () => window.clearTimeout(timer);
  }, []);

  if (done) return null;

  return (
    <div className="aj-intro fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-burgundy text-cream" aria-hidden={false}>
      <div className="relative flex w-full max-w-md flex-col items-center px-8">
        <div className="relative h-24 w-64 sm:w-80" aria-hidden>
          <svg viewBox="0 0 320 110" className="aj-intro-cloud absolute inset-0 h-full w-full text-chocolate" fill="currentColor">
            <defs>
              <filter id="aj-soft" x="-20%" y="-20%" width="140%" height="160%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
            </defs>
            <g filter="url(#aj-soft)" opacity="0.95">
              <ellipse cx="160" cy="70" rx="120" ry="26" />
              <circle cx="95" cy="58" r="30" />
              <circle cx="145" cy="44" r="38" />
              <circle cx="200" cy="50" r="33" />
              <circle cx="245" cy="64" r="24" />
            </g>
          </svg>
          {PIECES.map((p, i) => (
            <span
              key={i}
              className={`aj-intro-piece absolute top-[72%] ${p.gold ? "bg-gold" : "bg-chocolate"} ${p.round ? "rounded-full" : "rounded-[2px]"}`}
              style={{
                left: `${p.left}%`,
                width: p.size,
                height: p.round ? p.size * 1.35 : p.size,
                animationDelay: `${p.delay}s`,
                ["--spin" as string]: `${p.spin}deg`,
              }}
            />
          ))}
        </div>
        <Logo className="aj-intro-logo mt-6 h-44 sm:h-56" />
      </div>
      <button
        type="button"
        onClick={() => setDone(true)}
        className="absolute bottom-8 end-8 rounded-full border border-cream/40 px-5 py-2 text-xs tracking-[0.2em] uppercase text-cream/90 transition-colors hover:bg-cream/10"
      >
        {tr("Skip", "تخطي")}
      </button>
    </div>
  );
}
