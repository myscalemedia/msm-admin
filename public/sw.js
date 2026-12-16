// Service worker: shows push notifications, tells open dashboard tabs to refresh, and opens the right page when a
// notification is clicked.
const CLIENT_KINDS = ["email", "instagram", "facebook", "inquiry", "meeting_request"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "My Scale Media", body: event.data ? event.data.text() : "" }; }
  const important = CLIENT_KINDS.includes(data.kind);
  event.waitUntil((async () => {
    await self.registration.showNotification(data.title || "My Scale Media", {
      body: data.body || "", icon: "/icon-192.png", badge: "/icon-192.png", data: { link: data.link || "/" },
      tag: data.link || undefined, renotify: Boolean(data.link),
      requireInteraction: important, // stays on screen until you act on it (desktop browsers)
      vibrate: important ? [200, 100, 200] : undefined,
    });
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of open) c.postMessage({ type: "msm-push", kind: data.kind || null });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = new URL((event.notification.data && event.notification.data.link) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if (c.url.startsWith(self.location.origin)) { await c.navigate(link).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(link);
  })());
});
