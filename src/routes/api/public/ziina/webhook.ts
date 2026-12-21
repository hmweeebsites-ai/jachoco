import { createFileRoute } from "@tanstack/react-router";

// Ziina calls this address when a payment changes. The caller is verified by its signature inside handleWebhook.
export const Route = createFileRoute("/api/public/ziina/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const { handleWebhook } = await import("@/lib/ziina.server");
        return handleWebhook(rawBody, request.headers.get("x-hmac-signature"));
      },
    },
  },
});
