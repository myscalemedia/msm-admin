// Service worker: shows push notifications and opens the right page when one is clicked.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "My Scale Media", body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(data.title || "My Scale Media", {
    body: data.body || "", icon: "/icon-192.png", badge: "/icon-192.png", data: { link: data.link || "/" }, tag: data.link || undefined, renotify: Boolean(data.link),
  }));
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
