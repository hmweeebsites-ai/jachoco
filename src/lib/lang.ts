import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

export type Lang = "en" | "ar";
export const LANG_COOKIE = "aj_lang";

function parseLang(cookie: string): Lang {
  const match = /(?:^|;\s*)aj_lang=(en|ar)/.exec(cookie);
  return match?.[1] === "ar" ? "ar" : "en";
}

/** Reads the visitor's language from the cookie, on the server and in the browser. */
export const readLang = createIsomorphicFn()
  .server((): Lang => parseLang(getRequestHeader("cookie") ?? ""))
  .client((): Lang => parseLang(document.cookie));

export function writeLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}
