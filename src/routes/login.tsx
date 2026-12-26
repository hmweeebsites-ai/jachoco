import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getOwnerExists, setupOwner } from "@/lib/store.functions";
import { MIN_PASSWORD_LENGTH, OWNER_EMAIL } from "@/lib/owner";
import { ADMIN_APP_HEAD } from "@/lib/admin-app";
import { orderIdFromPath } from "@/lib/notify";
import { AFTER_LOGIN_KEY } from "@/lib/after-login";
import { useLang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/store/Logo";
import { LangSwitch } from "@/components/store/StoreLayout";

export const Route = createFileRoute("/login")({
  head: () => ({
    links: ADMIN_APP_HEAD.links,
    meta: [
      ...ADMIN_APP_HEAD.meta,
      { title: "Admin sign in — JA Chocolicious" },
      { name: "description", content: "Sign in to the JA Chocolicious dashboard." },
      { property: "og:title", content: "Admin sign in — JA Chocolicious" },
      { property: "og:description", content: "Sign in to the JA Chocolicious dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Login,
});

function Login() {
  const { tr } = useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const checkOwner = useServerFn(getOwnerExists);
  const createOwner = useServerFn(setupOwner);
  const owner = useQuery({ queryKey: ["owner-exists"], queryFn: () => checkOwner() });
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstTime = owner.data === false;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (firstTime) {
      if (password.length < MIN_PASSWORD_LENGTH) return setError(tr(`Use at least ${MIN_PASSWORD_LENGTH} characters.`, `استخدم ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`));
      if (password !== repeat) return setError(tr("The two passwords do not match.", "كلمتا المرور غير متطابقتين."));
    }
    setBusy(true);
    try {
      if (firstTime) {
        const result = await createOwner({ data: { password } });
        if (!result.ok && result.error !== "EXISTS") {
          setError(tr("The password could not be saved. Please try again.", "تعذر حفظ كلمة المرور. حاول مرة أخرى."));
          return;
        }
        await queryClient.invalidateQueries({ queryKey: ["owner-exists"] });
      }
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password });
      if (signInError) {
        setError(tr("Wrong password. Please try again.", "كلمة المرور غير صحيحة. حاول مرة أخرى."));
        return;
      }
      // Signing in after tapping an alert goes on to that order.
      const orderId = orderIdFromPath(sessionStorage.getItem(AFTER_LOGIN_KEY));
      sessionStorage.removeItem(AFTER_LOGIN_KEY);
      if (orderId) await navigate({ to: "/admin/orders/$id", params: { id: orderId } });
      else await navigate({ to: "/admin" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-primary px-4 py-10 text-primary-foreground">
      <div className="w-full max-w-sm rounded-md bg-background p-8 text-foreground shadow-soft">
        <Link to="/" className="block text-primary" aria-label="JA Chocolicious">
          <Logo className="mx-auto h-28" />
        </Link>
        {owner.isPending ? (
          <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        ) : owner.isError ? (
          <div className="mt-6 text-center">
            <p className="text-destructive">{tr("The sign-in page could not be loaded.", "تعذر تحميل صفحة الدخول.")}</p>
            <Button variant="outline" className="mt-3" onClick={() => void owner.refetch()}>{tr("Try again", "حاول مرة أخرى")}</Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="text-center">
              <h1 className="text-2xl text-primary">{firstTime ? tr("Create your admin password", "أنشئ كلمة مرور الإدارة") : tr("Admin dashboard", "لوحة الإدارة")}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {firstTime
                  ? tr("This is done once. You will use this password every time you open the dashboard.", "تُنفَّذ هذه الخطوة مرة واحدة. ستستخدم هذه الكلمة في كل مرة تفتح لوحة الإدارة.")
                  : tr("Enter your password to continue.", "أدخل كلمة المرور للمتابعة.")}
              </p>
            </div>
            <div>
              <Label htmlFor="password">{tr("Password", "كلمة المرور")}</Label>
              <Input id="password" type="password" dir="ltr" autoComplete={firstTime ? "new-password" : "current-password"} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 bg-card" />
            </div>
            {firstTime && (
              <div>
                <Label htmlFor="repeat">{tr("Repeat password", "أعد كتابة كلمة المرور")}</Label>
                <Input id="repeat" type="password" dir="ltr" autoComplete="new-password" maxLength={72} value={repeat} onChange={(e) => setRepeat(e.target.value)} className="mt-1.5 bg-card" />
              </div>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="h-11 w-full" disabled={busy || !password}>
              {busy && <Loader2 className="animate-spin" />} {firstTime ? tr("Save password and enter", "حفظ كلمة المرور والدخول") : tr("Sign in", "دخول")}
            </Button>
          </form>
        )}
      </div>
      <LangSwitch className="mt-6 text-cream" />
    </div>
  );
}
