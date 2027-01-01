import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkPayment, connectWebhook, paymentSetup, shopAccountProblem, startPayment, trustThisServer } from "./ziina.server";

const tokenInput = (d: unknown) => z.object({ token: z.string().uuid() }).parse(d);

type AuthContext = { supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }> }; userId: string };
async function requireAdmin(context: AuthContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden");
}

/** The order link's unguessable token is what lets a customer pay for their own order. */
export const payOrder = createServerFn({ method: "POST" })
  .inputValidator(tokenInput)
  .handler(async ({ data }) => startPayment(data.token, getRequestHeader("origin") ?? null));

/** Checks the payment with Ziina itself; coming back from the payment page proves nothing. */
export const checkOrderPayment = createServerFn({ method: "POST" })
  .inputValidator(tokenInput)
  .handler(async ({ data }) => checkPayment(data.token));

export const getPaymentSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    await trustThisServer(context.supabase);
    return { ...(await paymentSetup()), accountProblem: await shopAccountProblem(context.supabase) };
  });

export const connectZiinaWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    await trustThisServer(context.supabase);
    return connectWebhook();
  });
