import { createFileRoute } from "@tanstack/react-router";

// Serves the store's own pictures (product photos, logo, banners) to visitors.
// The folder holds only images the admin uploaded for public display.
export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        if (!/^[a-z0-9][a-z0-9/_-]{0,180}\.(png|jpe?g|webp|gif|avif)$/i.test(path) || path.includes("//")) {
          return new Response("Not found", { status: 404 });
        }
        const { downloadMedia } = await import("@/lib/store.server");
        const { data, error } = await downloadMedia(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(data, {
          headers: {
            "Content-Type": data.type || "application/octet-stream",
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
