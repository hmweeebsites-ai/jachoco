import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AFTER_LOGIN_KEY } from "@/lib/after-login";

// Everything under this folder needs a signed-in user. The session lives in the browser, so this runs there only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      sessionStorage.setItem(AFTER_LOGIN_KEY, location.pathname);
      throw redirect({ to: "/login" });
    }
    return { userId: data.user.id };
  },
  component: () => <Outlet />,
});
