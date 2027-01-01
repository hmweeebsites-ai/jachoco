import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Called on a schedule and by the database: sends alerts that are still waiting and retries the ones that failed earlier.
export const Route = createFileRoute("/api/public/notifications/dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ping = request.headers.get("x-alert-ping");
        // Either the schedule, or the database saying an alert is waiting (with a one-time number only it could write).
        const { isDatabasePing } = await import("@/lib/notify.server");
        const authFailure = ping && (await isDatabasePing(ping)) ? null : await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { dispatchNotifications, pruneDeliveries } = await import("@/lib/notify.server");
        const result = await dispatchNotifications(20);
        await pruneDeliveries();
        return Response.json({ success: true, ...result });
      },
    },
  },
});
