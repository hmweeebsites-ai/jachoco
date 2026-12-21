import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Called on a schedule: sends alerts that are still waiting and retries the ones that failed earlier.
export const Route = createFileRoute("/api/public/notifications/dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { dispatchNotifications, pruneDeliveries } = await import("@/lib/notify.server");
        const result = await dispatchNotifications(20);
        await pruneDeliveries();
        return Response.json({ success: true, ...result });
      },
    },
  },
});
