// Shows push alerts (new orders, order updates) even when the site is closed. It caches nothing.
self.addEventListener("install", () => self.skipWaiting());
// Taking over open pages lets a tapped alert move an open dashboard to its order.
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "JA Chocolicious", {
      body: d.body || "",
      tag: d.tag || undefined,
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      lang: d.lang || "en",
      dir: d.lang === "ar" ? "rtl" : "ltr",
      data: { url: d.url || "/" },
    }),
  );
});

async function openAlert(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const same = windows.find((w) => w.url === url);
  if (same) return same.focus();
  // An open dashboard is moved to the order; a customer's shop tab is never taken over.
  if (new URL(url).pathname.startsWith("/admin")) {
    const dashboard = windows.find((w) => new URL(w.url).pathname.startsWith("/admin"));
    if (dashboard) {
      try {
        const moved = await dashboard.navigate(url);
        if (moved) return moved.focus();
      } catch {
        // This window cannot be moved: open the order in a new one.
      }
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(openAlert(url));
});
