import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { readLang, type Lang } from "../lib/lang";
import { LangProvider } from "../lib/i18n";
import { CartProvider } from "../lib/cart";
import { IntroAnimation } from "../components/store/IntroAnimation";
import { Toaster } from "../components/ui/sonner";
import { supabase } from "../integrations/supabase/client";

function useRouteLang(): Lang {
  return useRouterState({ select: (s) => ((s.matches[0]?.context as { lang?: Lang } | undefined)?.lang === "ar" ? "ar" : "en") });
}

function NotFoundComponent() {
  const ar = useRouteLang() === "ar";
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-semibold text-primary">404</h1>
        <h2 className="mt-4 text-2xl text-foreground">{ar ? "الصفحة غير موجودة" : "Page not found"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {ar ? "الصفحة التي تبحث عنها غير موجودة أو تم نقلها." : "The page you're looking for doesn't exist or has been moved."}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {ar ? "العودة للرئيسية" : "Go home"}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const ar = useRouteLang() === "ar";
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl text-foreground">{ar ? "تعذر تحميل الصفحة" : "This page didn't load"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {ar ? "حدث خطأ من جهتنا. حاول مرة أخرى أو عد إلى الرئيسية." : "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {ar ? "حاول مرة أخرى" : "Try again"}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {ar ? "الرئيسية" : "Go home"}
          </a>
        </div>
      </div>
    </div>
  );
}

// Marks the intro as already seen before the page paints, so it never replays within a visit.
const introScript = `try{if(sessionStorage.getItem("aj_intro"))document.documentElement.setAttribute("data-intro","seen")}catch(e){}`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: () => ({ lang: readLang() }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "JA Chocolicious — Handmade chocolate from an Emirati home" },
      { name: "description", content: "JA Chocolicious: handmade chocolate boxes and trays, made with care in the UAE. Order online for delivery." },
      { name: "author", content: "JA Chocolicious" },
      { property: "og:title", content: "JA Chocolicious — Handmade chocolate from an Emirati home" },
      { property: "og:description", content: "Handmade chocolate boxes and trays, made with care in the UAE. Order online for delivery." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "JA Chocolicious" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=Jost:wght@300;400;500;600&family=Tajawal:wght@400;500;700&display=swap",
      },
    ],
    scripts: [{ children: introScript }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const lang = useRouteLang();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient, lang } = Route.useRouteContext();
  const router = useRouter();
  const isAdmin = useRouterState({ select: (s) => s.location.pathname.startsWith("/admin") });

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <LangProvider lang={lang}>
        <CartProvider>
          {!isAdmin && <IntroAnimation />}
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
          <Toaster position="top-center" />
        </CartProvider>
      </LangProvider>
    </QueryClientProvider>
  );
}
