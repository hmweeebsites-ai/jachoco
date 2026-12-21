import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CartLine } from "./pricing";

const STORAGE_KEY = "aj_cart_v1";

export const lineKey = (line: Pick<CartLine, "productId" | "choices">) => `${line.productId}:${line.choices.join("-")}`;

type CartContext = {
  lines: CartLine[];
  /** False until the saved cart has been read in the browser. */
  ready: boolean;
  count: number;
  add: (line: CartLine) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  clear: () => void;
};

const Ctx = createContext<CartContext | null>(null);

function readSaved(): CartLine[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((l): l is CartLine => typeof l === "object" && l !== null && typeof (l as CartLine).productId === "string" && Array.isArray((l as CartLine).choices))
      .map((l) => ({ productId: l.productId, quantity: Math.min(Math.max(Math.round(Number(l.quantity)) || 1, 1), 99), choices: l.choices.map((c) => Number(c) || 0) }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLines(readSaved());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines, ready]);

  const add = useCallback((line: CartLine) => {
    setLines((prev) => {
      const key = lineKey(line);
      const existing = prev.find((l) => lineKey(l) === key);
      if (!existing) return [...prev, line];
      return prev.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(l.quantity + line.quantity, 99) } : l));
    });
  }, []);
  const setQuantity = useCallback((key: string, quantity: number) => {
    setLines((prev) => prev.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(Math.max(quantity, 1), 99) } : l)));
  }, []);
  const remove = useCallback((key: string) => setLines((prev) => prev.filter((l) => lineKey(l) !== key)), []);
  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<CartContext>(
    () => ({ lines, ready, count: lines.reduce((n, l) => n + l.quantity, 0), add, setQuantity, remove, clear }),
    [lines, ready, add, setQuantity, remove, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
