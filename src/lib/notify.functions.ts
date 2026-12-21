import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dispatchNotifications, pushPublicKey, removeDevice, saveAdminDevice, saveOrderDevice, sendTest } from "./notify.server";

const subscription = z.object({
  endpoint: z.string().url().max(1000),
  p256dh: z.string().min(20).max(200),
  auth: z.string().min(8).max(100),
  lang: z.enum(["en", "ar"]),
});

type AuthContext = { supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }> }; userId: string };

async function requireAdmin(context: AuthContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden");
}

export const getPushKey = createServerFn({ method: "GET" }).handler(async () => ({ key: await pushPublicKey() }));

export const registerAdminDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => subscription.parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return saveAdminDevice(context.userId, data);
  });

export const registerOrderDevice = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string().uuid(), subscription }).parse(d))
  .handler(async ({ data }) => saveOrderDevice(data.token, data.subscription));

/** The push address is an unguessable secret of one browser, so knowing it is enough to remove it. */
export const unregisterDevice = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ endpoint: z.string().url().max(1000) }).parse(d))
  .handler(async ({ data }) => {
    await removeDevice(data.endpoint);
    return { ok: true };
  });

/** Sends what is waiting right after the admin changes an order or stock. */
export const flushNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    return dispatchNotifications();
  });

export const testNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ channel: z.enum(["in_app", "push", "email"]), lang: z.enum(["en", "ar"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return sendTest(data.channel, context.userId, data.lang);
  });
