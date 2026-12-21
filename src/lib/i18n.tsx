import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { writeLang, type Lang } from "./lang";

type LangContext = {
  lang: Lang;
  isAr: boolean;
  /** Picks the English or Arabic text for the current language. */
  tr: (en: string, ar: string) => string;
  /** Picks the `_en` or `_ar` field of a record, falling back to the other language. */
  pick: (row: Record<string, unknown>, field: string) => string;
  setLang: (lang: Lang) => void;
};

const Ctx = createContext<LangContext | null>(null);

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const router = useRouter();
  const value = useMemo<LangContext>(() => {
    const isAr = lang === "ar";
    return {
      lang,
      isAr,
      tr: (en, ar) => (isAr ? ar : en),
      pick: (row, field) => {
        const first = row[`${field}_${lang}`];
        const other = row[`${field}_${isAr ? "en" : "ar"}`];
        return (typeof first === "string" && first.trim() ? first : typeof other === "string" ? other : "") as string;
      },
      setLang: (next) => {
        writeLang(next);
        void router.invalidate();
      },
    };
  }, [lang, router]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang(): LangContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLang must be used inside LangProvider");
  return ctx;
}
